import 'reflect-metadata';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { and, eq } from 'drizzle-orm';
import { ingestDocumentInputSchema, ingestionResultSchema, parseEnvironment } from '@nexus/shared';
import { loadRootEnv, repositoryRoot } from '@nexus/shared/node';
import type { IngestionService } from '../ingestion/ingestion.service';
import type { DrizzleDb } from '../database/database.provider';
export interface IngestionRuntime {
  service: Pick<IngestionService, 'ingestFile' | 'syncAllForUser'>;
  validateUser: (userId: string) => Promise<void>;
  close: () => Promise<void>;
  enableShutdownHooks?: () => void;
}
interface CliIO {
  loadEnv: () => void;
  write: (value: unknown) => void;
  error: (message: string) => void;
}
export function parseIngestionArgs(args: string[]) {
  try {
    const parsed = parseArgs({
      args,
      options: {
        'user-id': { type: 'string' },
        file: { type: 'string' },
        all: { type: 'boolean' },
        force: { type: 'boolean' },
      },
      strict: true,
      allowPositionals: false,
      tokens: true,
    });
    const seen = new Set<string>();
    for (const token of parsed.tokens) {
      if (token.kind === 'option') {
        if (seen.has(token.name)) throw new Error('Duplicate argument');
        seen.add(token.name);
      }
    }

    const userId = ingestDocumentInputSchema.shape.userId.parse(parsed.values['user-id']);
    const all = parsed.values.all ?? false;
    const file = parsed.values.file;
    if (all === (file !== undefined) || (file !== undefined && !file.trim()))
      throw new Error('Select file or all');

    return { userId, file, all, force: parsed.values.force ?? false };
  } catch {
    throw new Error('Invalid ingestion arguments');
  }
}

export async function createRuntimeContext(): Promise<IngestionRuntime> {
  const env = parseEnvironment(process.env);
  if (!/^gemini-embedding-.+/.test(env.EMBEDDING_MODEL))
    throw new Error('Unsupported embedding model');
  const compiled = (name: string) =>
    pathToFileURL(join(repositoryRoot, 'apps/api/dist', name)).href;
  const { AppModule } = (await import(compiled('app.module.js'))) as typeof import('../app.module');
  const app = await NestFactory.createApplicationContext(AppModule, {
    abortOnError: false,
    logger: false,
  });
  try {
    const { IngestionService } = (await import(
      compiled('ingestion/ingestion.service.js')
    )) as typeof import('../ingestion/ingestion.service');
    const { DRIZZLE_DB } = (await import(
      compiled('database/database.provider.js')
    )) as typeof import('../database/database.provider');
    const { users } = (await import(
      compiled('database/schema.js')
    )) as typeof import('../database/schema');
    const db = app.get<DrizzleDb>(DRIZZLE_DB);
    let closing: Promise<void> | undefined;

    return {
      service: app.get(IngestionService),
      validateUser: async (userId: string) => {
        const [user] = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.id, userId), eq(users.isActive, true)))
          .limit(1);
        if (!user) throw new Error('User unavailable');
      },
      close: () => (closing ??= app.close()),
      enableShutdownHooks: () => {
        app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
      },
    };
  } catch {
    await app.close();
    throw new Error('Ingestion initialization failed');
  }
}

const defaultIO: CliIO = {
  loadEnv: loadRootEnv,
  write: (value) => console.log(JSON.stringify(value)),
  error: (message) => console.error(message),
};
export async function runIngestion(
  args = process.argv.slice(2),
  factory: () => Promise<IngestionRuntime> = createRuntimeContext,
  io: CliIO = defaultIO,
): Promise<number> {
  let runtime: IngestionRuntime | undefined;
  let code = 1;
  try {
    const command = parseIngestionArgs(args);
    io.loadEnv();
    runtime = await factory();
    runtime.enableShutdownHooks?.();
    await runtime.validateUser(command.userId);
    const result = command.all
      ? await runtime.service.syncAllForUser(command.userId, undefined, command.force)
      : await runtime.service.ingestFile(command.userId, command.file!, command.force);
    io.write(result);
    code = ('action' in result ? result.action === 'failed' : result.failed > 0) ? 1 : 0;
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'partialResults' in error &&
      Array.isArray(error.partialResults)
    ) {
      const partial = error.partialResults.map((result) => ingestionResultSchema.safeParse(result));
      if (partial.length && partial.every((result) => result.success))
        io.write({ completed: false, results: partial.map((result) => result.data) });
    }

    const message = error instanceof Error ? error.message : '';
    io.error(
      message === 'Invalid ingestion arguments' ||
        message === 'User unavailable' ||
        /^Invalid environment configuration: [A-Z_, ]+$/.test(message)
        ? message
        : 'Ingestion failed; verify configuration and document diagnostics',
    );
  } finally {
    if (runtime) {
      try {
        await runtime.close();
      } catch {
        io.error('Unable to close ingestion resources');
        code = 1;
      }
    }
  }

  return code;
}

if (require.main === module)
  void runIngestion().then((code) => {
    process.exitCode = code;
  });

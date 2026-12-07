import { ConfigService } from '@nestjs/config';
import { parseEnvironment, type McpAuthContext } from '@nexus/shared';
import type { S3Client } from '@aws-sdk/client-s3';
import type { Genkit } from 'genkit';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createMcpFixture } from './mcp-app';
import { authEnv } from './auth-fixtures';
import { VersionedS3 } from './mcp-fixtures';
import { FakeGenkit } from './ingestion-fixtures';
import { McpToolsService } from '../../src/mcp/mcp-tools.service';
import { McpDailyLockService, createDailyLockPool } from '../../src/mcp/mcp-daily-lock.service';
import { R2StorageService } from '../../src/storage/r2-storage.service';
import { NoteParserService } from '../../src/storage/note-parser.service';
import { EmbeddingService } from '../../src/ai/embedding.service';
import type { ConfiguredEmbedder } from '../../src/ai/genkit.provider';
import { IngestionService } from '../../src/ingestion/ingestion.service';
import { MarkdownChunkerService } from '../../src/ingestion/markdown-chunker.service';
import * as schema from '../../src/database/schema';
export async function createDiaryFixture(vaultRoot = '') {
  const f = await createMcpFixture({
    searchMemory: (ctx, input) => tools.searchMemory(ctx, input),
    logWork: (ctx, input) => tools.logWork(ctx, input),
    listProjects: (ctx, input) => tools.listProjects(ctx, input),
  });
  const config = new ConfigService(
    parseEnvironment({ ...authEnv, DATABASE_URL: f.db.url, R2_VAULT_ROOT: vaultRoot }),
  );
  const s3 = new VersionedS3();
  const ai = new FakeGenkit();
  const orm = drizzle(f.db.pool, { schema });
  const storage = new R2StorageService(s3 as unknown as S3Client, config, async () => 'unused');
  const parser = new NoteParserService(vaultRoot);
  const embeddings = new EmbeddingService(
    ai as unknown as Genkit,
    {} as ConfiguredEmbedder,
    config,
  );
  const ingestion = new IngestionService(
    orm,
    storage,
    parser,
    new MarkdownChunkerService(),
    embeddings,
    ai as unknown as Genkit,
    config,
  );
  const locks = new McpDailyLockService(createDailyLockPool(f.db.url));
  const tools: McpToolsService = new McpToolsService(
    orm,
    embeddings,
    config,
    storage,
    parser,
    ingestion,
    locks,
  );
  const ctx: McpAuthContext = {
    userId: f.owner,
    tokenId: f.tokenId,
    allowedEnvironments: ['pessoal', 'profissional'],
    permissions: ['read', 'write'],
  };

  return {
    ...f,
    tools,
    ctx,
    orm,
    config,
    s3,
    ai,
    storage,
    parser,
    embeddings,
    ingestion,
    locks,
    close: async () => {
      try {
        await locks.onApplicationShutdown();
        await storage.onModuleDestroy();
      } finally {
        await f.close();
      }
    },
  };
}

import { parseArgs } from 'node:util';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { normalizeMcpTokenInput, parseSeedEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { createDatabasePool } from '../database/database.provider';
import * as schema from '../database/schema';
import { issueMcpToken } from '../mcp-tokens/mcp-token-issuance';
async function main(): Promise<void> {
  let pool: ReturnType<typeof createDatabasePool> | undefined;
  try {
    loadRootEnv();
    const env = parseSeedEnvironment(process.env);
    let args: ReturnType<typeof parseArgs>;
    try {
      args = parseArgs({
        options: {
          email: { type: 'string' },
          name: { type: 'string' },
          envs: { type: 'string' },
          permissions: { type: 'string' },
        },
        strict: true,
        allowPositionals: false,
        tokens: true,
      });
    } catch {
      throw new Error('Invalid seed arguments');
    }

    const seen = new Set<string>();
    for (const token of args.tokens ?? []) {
      if (token.kind === 'option') {
        if (seen.has(token.name)) throw new Error('Invalid seed arguments');
        seen.add(token.name);
      }
    }

    const email = z.string().trim().toLowerCase().email().parse(args.values.email);
    const input = normalizeMcpTokenInput({
      name: args.values.name,
      allowedEnvironments:
        typeof args.values.envs === 'string' ? args.values.envs.split(',') : undefined,
      permissions:
        typeof args.values.permissions === 'string'
          ? args.values.permissions.split(',').map((p) => p.trim())
          : undefined,
    });
    if (!env.ALLOWED_EMAILS.includes(email)) throw new Error('Email not allowed');
    pool = createDatabasePool(env.DATABASE_URL);
    const db = drizzle(pool, { schema });
    const result = await db.transaction(async (tx) => {
      const lookup = () =>
        tx.select().from(schema.users).where(eq(schema.users.email, email)).for('update');
      let [user] = await lookup();
      if (!user) {
        const inserted = await tx
          .insert(schema.users)
          .values({ googleId: `seed:${email}`, email, isActive: true })
          .onConflictDoNothing()
          .returning();
        user = inserted[0] ?? (await lookup())[0];
      }

      if (!user) throw new Error('Service unavailable');
      if (!user.isActive) throw new Error('User is inactive');
      const token = await issueMcpToken(tx, user.id, input);

      return { userId: user.id, token };
    });
    console.log(
      `userId: ${result.userId}\ntokenId: ${result.token.id}\ntokenPrefix: ${result.token.tokenPrefix}\nallowedEnvironments: ${JSON.stringify(result.token.allowedEnvironments)}\nBearer Token: Bearer ${result.token.plainTextToken}\nGuarde este segredo agora. Ele não será exibido novamente.`,
    );
    process.exitCode = 0;
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? 'Invalid seed arguments'
        : error instanceof Error &&
            ['Invalid seed arguments', 'Email not allowed', 'User is inactive'].includes(
              error.message,
            )
          ? error.message
          : 'Service unavailable: verify seed configuration and database';
    console.error(message);
    process.exitCode = 1;
  } finally {
    if (pool) {
      try {
        await pool.end();
      } catch {
        console.error('Unable to close seed connection');
        process.exitCode = 1;
      }
    }
  }
}

void main();

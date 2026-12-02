import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';
import { createAuthApp } from '../support/auth-app';
import { issueMcpToken } from '../../src/mcp-tokens/mcp-token-issuance';
import * as schema from '../../src/database/schema';
loadRootEnv();
test(
  'secrets never enter list, errors, persistence or application logging',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    let ctx: Awaited<ReturnType<typeof createAuthApp>> | undefined;
    const logs: unknown[] = [];
    const spies = ['log', 'error', 'warn', 'debug', 'verbose'].map((method) =>
      mock.method(Logger.prototype, method as 'log', (...args: unknown[]) => {
        logs.push(args);
      }),
    );
    try {
      await db.migrate();
      const owner = await insertUser(db.pool);
      const token = await issueMcpToken(drizzle(db.pool, { schema }), owner, {
        name: 'Secret',
        allowedEnvironments: ['personal'],
      });
      ctx = await createAuthApp(db.url);
      const jwt = await ctx.jwt.signAsync({ sub: owner, email: 'owner@example.test' });
      const list = await (await ctx.request('/mcp-tokens', jwt)).text();
      const persisted = (await db.pool.query('SELECT * FROM mcp_tokens WHERE id=$1', [token.id]))
        .rows[0];
      assert(!JSON.stringify(persisted).includes(token.plainTextToken));
      assert(!list.includes(token.plainTextToken));
      assert(!list.includes(persisted.token_hash));
      await ctx.pool.end();
      const failure = await ctx.request('/mcp/whoami', token.plainTextToken);
      assert.equal(failure.status, 503);
      const body = await failure.text();
      assert(!body.includes(token.plainTextToken));
      assert(!body.includes(persisted.token_hash));
      assert(!JSON.stringify(logs).includes(token.plainTextToken));
      assert(!JSON.stringify(logs).includes(persisted.token_hash));
    } finally {
      spies.forEach((spy) => spy.mock.restore());
      if (ctx) {
        try {
          await ctx.app.close();
        } catch {
          // The pool was deliberately ended above to simulate database unavailability.
        }
      }

      await db.close();
    }
  },
);

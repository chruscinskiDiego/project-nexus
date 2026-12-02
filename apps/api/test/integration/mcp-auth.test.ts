import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drizzle } from 'drizzle-orm/node-postgres';
import { setTimeout as delay } from 'node:timers/promises';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';
import { createAuthApp } from '../support/auth-app';
import { issueMcpToken } from '../../src/mcp-tokens/mcp-token-issuance';
import * as schema from '../../src/database/schema';
loadRootEnv();
test(
  'real MCP authentication uses joined active user and exact scope and tracks last use',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    let ctx: Awaited<ReturnType<typeof createAuthApp>> | undefined;
    try {
      await db.migrate();
      const orm = drizzle(db.pool, { schema });
      const owner = await insertUser(db.pool);
      ctx = await createAuthApp(db.url);
      const token = await issueMcpToken(orm, owner, {
        name: 'Read only',
        allowedEnvironments: ['personal'],
        permissions: ['read'],
      });
      const other = await insertUser(db.pool);
      const otherToken = await issueMcpToken(orm, other, {
        name: 'Other owner',
        allowedEnvironments: ['work'],
        permissions: ['write'],
      });
      const otherResult = await ctx.request('/mcp/whoami', otherToken.plainTextToken);
      assert.equal(otherResult.status, 200);
      assert.deepEqual(await otherResult.json(), {
        userId: other,
        tokenId: otherToken.id,
        allowedEnvironments: ['work'],
        permissions: ['write'],
      });
      await db.pool.query('DELETE FROM users WHERE id=$1', [other]);
      assert.equal((await ctx.request('/mcp/whoami', otherToken.plainTextToken)).status, 401);
      const good = await ctx.request(
        '/mcp/whoami?userId=attacker&allowedEnvironments=work',
        token.plainTextToken,
      );
      assert.equal(good.status, 200);
      assert.equal(good.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await good.json(), {
        userId: owner,
        tokenId: token.id,
        allowedEnvironments: ['personal'],
        permissions: ['read'],
      });
      const end = Date.now() + 3000;
      let lastUsed: unknown;
      do {
        lastUsed = (
          await db.pool.query('SELECT last_used_at FROM mcp_tokens WHERE id=$1', [token.id])
        ).rows[0].last_used_at;
        if (lastUsed) break;
        await delay(50);
      } while (Date.now() < end);

      assert(lastUsed);
      const jwt = await ctx.jwt.signAsync({ sub: owner, email: 'owner@example.test' });
      assert.equal((await ctx.request('/mcp/whoami', jwt)).status, 401);
      assert.equal((await ctx.request('/mcp/whoami')).status, 401);
      await db.pool.query('UPDATE users SET is_active=false WHERE id=$1', [owner]);
      assert.equal((await ctx.request('/mcp/whoami', token.plainTextToken)).status, 401);
      await db.pool.query('UPDATE users SET is_active=true WHERE id=$1', [owner]);
      const expired = await issueMcpToken(orm, owner, {
        name: 'Expired',
        allowedEnvironments: ['personal'],
        expiresAt: '2000-01-01T00:00:00Z',
      });
      const denied = await ctx.request('/mcp/whoami', expired.plainTextToken);
      assert.equal(denied.status, 401);
      assert.equal((await denied.json()).message, 'MCP token expired');
      assert.equal(
        (await db.pool.query('SELECT last_used_at FROM mcp_tokens WHERE id=$1', [expired.id]))
          .rows[0].last_used_at,
        null,
      );
      await db.pool.query('UPDATE mcp_tokens SET is_active=false WHERE id=$1', [token.id]);
      assert.equal((await ctx.request('/mcp/whoami', token.plainTextToken)).status, 401);
    } finally {
      if (ctx) await ctx.app.close();
      await db.close();
    }
  },
);

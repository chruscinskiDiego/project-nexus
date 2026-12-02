import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';
import { createAuthApp } from '../support/auth-app';
loadRootEnv();
test(
  'HTTP token CRUD isolates two owners, projects secrets and logically revokes',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    let ctx: Awaited<ReturnType<typeof createAuthApp>> | undefined;
    try {
      await db.migrate();
      ctx = await createAuthApp(db.url);
      const a = await insertUser(db.pool),
        b = await insertUser(db.pool);
      const jwtA = await ctx.jwt.signAsync({ sub: a, email: 'a@example.test' }),
        jwtB = await ctx.jwt.signAsync({ sub: b, email: 'b@example.test' });
      const post = (token: string, body: unknown) =>
        ctx!.request('/mcp-tokens', token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      const response = await post(jwtA, {
        name: ' Work ',
        allowedEnvironments: [' Personal ', 'PERSONAL', 'work'],
        userId: b,
      });
      assert.equal(response.status, 201);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const token = await response.json();
      assert.match(token.plainTextToken, /^nxs_live_[a-f0-9]{64}$/);
      assert.deepEqual(token.allowedEnvironments, ['personal', 'work']);
      assert.deepEqual(token.permissions, ['read', 'write']);
      const row = (await db.pool.query('SELECT * FROM mcp_tokens WHERE id=$1', [token.id])).rows[0];
      assert.equal(row.user_id, a);
      assert.equal(row.token_hash, createHash('sha256').update(token.plainTextToken).digest('hex'));
      assert(!JSON.stringify(row).includes(token.plainTextToken));
      await post(jwtB, { name: 'Other', allowedEnvironments: ['other'] });
      for (const body of [
        { name: 'A', allowedEnvironments: ['x'] },
        { name: 'Valid', allowedEnvironments: [] },
        { name: 'Valid', allowedEnvironments: [' '] },
        { name: 'Valid', allowedEnvironments: ['x'], permissions: [] },
        { name: 'Valid', allowedEnvironments: ['x'], expiresAt: 'bad' },
      ])
        assert.equal((await post(jwtA, body)).status, 400);
      assert.equal((await ctx.request('/mcp-tokens', token.plainTextToken)).status, 401);
      assert.equal(
        (await ctx.request('/mcp-tokens/' + token.id, jwtB, { method: 'DELETE' })).status,
        404,
      );
      assert.equal(
        (await ctx.request('/mcp-tokens/' + randomUUID(), jwtB, { method: 'DELETE' })).status,
        404,
      );
      assert.equal(
        (await ctx.request('/mcp-tokens/invalid', jwtA, { method: 'DELETE' })).status,
        400,
      );
      await db.pool.query(
        "INSERT INTO mcp_audit_logs(user_id,token_id,tool_name) VALUES ($1,$2,'fixture')",
        [a, token.id],
      );
      for (let i = 0; i < 2; i++)
        assert.equal(
          (await ctx.request('/mcp-tokens/' + token.id, jwtA, { method: 'DELETE' })).status,
          200,
        );
      assert.equal(
        (await db.pool.query('SELECT is_active FROM mcp_tokens WHERE id=$1', [token.id])).rows[0]
          .is_active,
        false,
      );
      assert.equal(
        (await db.pool.query('SELECT token_id FROM mcp_audit_logs')).rows[0].token_id,
        token.id,
      );
      const later = await (
        await post(jwtA, {
          name: 'Expired listed',
          allowedEnvironments: ['personal'],
          expiresAt: '2000-01-01T00:00:00Z',
        })
      ).json();
      const list = await (await ctx.request('/mcp-tokens', jwtA)).json();
      assert.equal(list.length, 2);
      assert.deepEqual(
        list.map((x: { id: string }) => x.id),
        [later.id, token.id],
      );
      assert.equal(list[1].isActive, false);
      assert(!('tokenHash' in list[0]));
      assert(!('plainTextToken' in list[0]));
    } finally {
      if (ctx) await ctx.app.close();
      await db.close();
    }
  },
);

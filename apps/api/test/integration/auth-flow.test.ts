import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { createAuthApp } from '../support/auth-app';
import { AuthService } from '../../src/auth/auth.service';
import { googleProfile } from '../support/auth-fixtures';
const run = promisify(execFile);
loadRootEnv();
test(
  'seed to MCP, first Google binding to JWT, administrative revoke and inactivation',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    let ctx: Awaited<ReturnType<typeof createAuthApp>> | undefined;
    try {
      await db.migrate();
      const cli = await run(
        process.execPath,
        [
          resolve(__dirname, '../../src/scripts/seed-token.js'),
          '--email',
          'owner@example.test',
          '--name',
          'Initial',
          '--envs',
          'personal',
        ],
        {
          env: { ...process.env, DATABASE_URL: db.url, ALLOWED_EMAILS: 'owner@example.test' },
          timeout: 10000,
        },
      );
      const secret = cli.stdout.match(/Bearer Token: Bearer (nxs_live_[a-f0-9]{64})/)?.[1];
      assert(secret);
      ctx = await createAuthApp(db.url);
      const first = await ctx.request('/mcp/whoami', secret);
      assert.equal(first.status, 200);
      const identity = await first.json();
      const auth = ctx.app.get(AuthService);
      const user = await auth.validateGoogleLogin(googleProfile());
      assert.equal(user.id, identity.userId);
      const session = await auth.login(user);
      for (const bad of [
        await ctx.jwt.signAsync({ sub: user.id, email: user.email }, { expiresIn: -1 }),
        await ctx.jwt.signAsync({ sub: 'not-a-uuid', email: user.email }),
        await ctx.jwt.signAsync({ sub: user.id, email: user.email }, { algorithm: 'HS384' }),
      ])
        assert.equal((await ctx.request('/auth/me', bad)).status, 401);
      assert.equal((await ctx.request('/auth/me', session.accessToken)).status, 200);
      assert.equal((await ctx.request('/auth/me', secret)).status, 401);
      assert.equal((await ctx.request('/mcp/whoami', session.accessToken)).status, 401);
      const created = await ctx.request('/mcp-tokens', session.accessToken, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Control',
          allowedEnvironments: ['work'],
          permissions: ['write'],
        }),
      });
      assert.equal(created.status, 201);
      const token = await created.json();
      const machine = await ctx.request('/mcp/whoami', token.plainTextToken);
      assert.equal(machine.status, 200);
      assert.deepEqual((await machine.json()).permissions, ['write']);
      assert.equal(
        (await ctx.request('/mcp-tokens/' + token.id, session.accessToken, { method: 'DELETE' }))
          .status,
        200,
      );
      assert.equal((await ctx.request('/mcp/whoami', token.plainTextToken)).status, 401);
      await db.pool.query('UPDATE users SET is_active=false WHERE id=$1', [user.id]);
      assert.equal((await ctx.request('/auth/me', session.accessToken)).status, 401);
      assert.equal((await ctx.request('/mcp/whoami', secret)).status, 401);
    } finally {
      if (ctx) await ctx.app.close();
      await db.close();
    }
  },
);

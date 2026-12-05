import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { S3Client } from '@aws-sdk/client-s3';
import { loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { createAuthApp } from '../support/auth-app';
import { insertUser } from '../support/fixtures';
import { FakeS3, s3Error } from '../support/storage-fixtures';
loadRootEnv();

test(
  'storage diagnostic uses real JWT guard, isolates owners, validates prefix and sanitizes upstream errors',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    let ctx: Awaited<ReturnType<typeof createAuthApp>> | undefined;
    const client = new FakeS3();
    try {
      await db.migrate();
      ctx = await createAuthApp(db.url, client as unknown as S3Client);
      const a = await insertUser(db.pool),
        b = await insertUser(db.pool);
      const jwtA = await ctx.jwt.signAsync({ sub: a, email: 'a@example.test' });
      const jwtB = await ctx.jwt.signAsync({ sub: b, email: 'b@example.test' });
      for (const [userId, token] of [
        [a, jwtA],
        [b, jwtB],
      ]) {
        client.responses.push({
          Contents: [
            { Key: `${userId}/profissional/a.md`, Size: 1 },
            { Key: `${userId}/profissional/.trash/x.md`, Size: 1 },
          ],
        });
        const response = await ctx.request(
          '/storage/objects?prefix=profissional&userId=other',
          token,
        );
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await response.json(), [
          {
            r2Key: `${userId}/profissional/a.md`,
            relativePath: 'profissional/a.md',
            size: 1,
            etag: null,
            lastModified: null,
          },
        ]);
        assert.equal(client.calls.at(-1)?.input.Prefix, `${userId}/profissional`);
      }

      const sent = client.calls.length;
      for (const prefix of ['prefix=..%2F', 'prefix=a&prefix=b', 'prefix%5Bx%5D=a'])
        assert.equal((await ctx.request(`/storage/objects?${prefix}`, jwtA)).status, 400);
      for (const token of [
        undefined,
        'nxs_live_' + 'a'.repeat(64),
        await ctx.jwt.signAsync({ sub: a, email: 'a@example.test' }, { expiresIn: -1 }),
      ])
        assert.equal((await ctx.request('/storage/objects', token)).status, 401);
      await db.pool.query('UPDATE users SET is_active=false WHERE id=$1', [a]);
      assert.equal((await ctx.request('/storage/objects', jwtA)).status, 401);
      assert.equal(client.calls.length, sent);
      assert.deepEqual(await (await ctx.request('/storage/objects', jwtB)).json(), []);
      client.responses.push(s3Error('AccessDenied', 403));
      const failed = await ctx.request('/storage/objects', jwtB);
      assert.equal(failed.status, 503);
      assert(!JSON.stringify(await failed.json()).includes('secret'));
    } finally {
      if (ctx) await ctx.app.close();
      await db.close();
    }
  },
);

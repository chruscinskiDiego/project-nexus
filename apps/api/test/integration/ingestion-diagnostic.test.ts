import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { S3Client } from '@aws-sdk/client-s3';
import { loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { createAuthApp } from '../support/auth-app';
import { insertUser } from '../support/fixtures';
import { FakeS3, objectBody, s3Error } from '../support/storage-fixtures';
import { ingestionNote } from '../support/ingestion-fixtures';
loadRootEnv();
test(
  'administrative ingestion HTTP uses JWT scope, explicit 200, no-store, batch counters and safe failures',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    let ctx: Awaited<ReturnType<typeof createAuthApp>> | undefined;
    const storage = new FakeS3();
    try {
      await db.migrate();
      ctx = await createAuthApp(db.url, storage as unknown as S3Client);
      const a = await insertUser(db.pool),
        b = await insertUser(db.pool);
      const jwt = await ctx.jwt.signAsync({ sub: a, email: 'a@example.test' });
      const jwtB = await ctx.jwt.signAsync({ sub: b, email: 'b@example.test' });
      const post = (route: string, body: unknown, token = jwt) =>
        ctx!.request('/ingestion/' + route, token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      for (const token of [
        undefined,
        'nxs_live_' + 'a'.repeat(64),
        await ctx.jwt.signAsync({ sub: a, email: 'a@example.test' }, { expiresIn: -1 }),
      ])
        for (const route of ['documents', 'sync-file', 'sync-all']) {
          const response = await ctx.request(
            '/ingestion/' + route,
            token,
            route === 'documents'
              ? {}
              : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
          );
          assert.equal(response.status, 401);
        }

      for (const body of [{ relativePath: '../a.md' }, { relativePath: 'x', force: 'true' }, {}])
        assert.equal((await post('sync-file', body)).status, 400);
      assert.equal(storage.calls.length, 0);
      storage.responses.push({ Body: objectBody(ingestionNote) });
      const first = await post('sync-file', { relativePath: 'profissional/a.MD', userId: b });
      assert.equal(first.status, 200);
      assert.equal(first.headers.get('cache-control'), 'no-store');
      const indexed = await first.json();
      assert.equal(indexed.action, 'indexed');
      assert.equal(storage.calls.at(-1)?.input.Key, a + '/profissional/a.MD');
      const docs = await ctx.request('/ingestion/documents', jwt);
      assert.equal(docs.status, 200);
      assert.equal((await docs.json())[0].chunkCount, 3);
      assert.deepEqual(await (await ctx.request('/ingestion/documents', jwtB)).json(), []);
      storage.responses.push({ Body: objectBody('---\nenvironment: [broken\n---\n') });
      const failed = await post('sync-file', { relativePath: 'profissional/a.MD' });
      assert.equal(failed.status, 200);
      assert.equal((await failed.json()).action, 'failed');
      const after = await (await ctx.request('/ingestion/documents', jwt)).json();
      assert.equal(after[0].status, 'failed');
      assert.equal(after[0].chunkCount, 3);
      storage.responses.push(
        {
          Contents: [{ Key: a + '/profissional/a.MD', Size: 1 }],
          IsTruncated: true,
          NextContinuationToken: 'page2',
        },
        { Contents: [{ Key: a + '/_anexos/a.png', Size: 1 }] },
        { Body: objectBody(ingestionNote) },
      );
      const sync = await post('sync-all', {});
      assert.equal(sync.status, 200);
      const batch = await sync.json();
      assert.equal(batch.totalFiles, 2);
      assert.equal(batch.indexed, 1);
      assert.equal(batch.ignored, 1);
      assert.equal(
        storage.calls.filter((c) => c.constructor.name === 'ListObjectsV2Command').length,
        2,
      );
      storage.responses.push(s3Error('AccessDenied', 403));
      const unavailable = await post('sync-all', {});
      assert.equal(unavailable.status, 503);
      assert(!JSON.stringify(await unavailable.json()).includes('secret'));
      await db.pool.query('UPDATE users SET is_active=false WHERE id=$1', [a]);
      assert.equal((await ctx.request('/ingestion/documents', jwt)).status, 401);
    } finally {
      if (ctx) await ctx.app.close();
      await db.close();
    }
  },
);

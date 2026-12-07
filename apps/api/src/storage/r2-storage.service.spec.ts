import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import type { S3Client } from '@aws-sdk/client-s3';
import type { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { parseStorageEnvironment } from '@nexus/shared';
import { R2StorageService, StorageConditionalConflict } from './r2-storage.service';
import {
  FakeS3,
  storageEnv,
  ownerA,
  ownerB,
  objectBody,
  binaryContent,
  s3Error,
} from '../../test/support/storage-fixtures';
import { computeContentHash } from './content-hash';

function fixture() {
  const client = new FakeS3();
  const signed: unknown[] = [];
  const signer: typeof getSignedUrl = async (_client, command, options) => {
    signed.push({ input: command.input, ttl: options?.expiresIn });

    return 'https://example.test/signed';
  };

  return {
    client,
    signed,
    service: new R2StorageService(
      client as unknown as S3Client,
      new ConfigService(parseStorageEnvironment(storageEnv)),
      signer,
    ),
  };
}

test('every operation validates owner/key before sending or signing', async () => {
  const { client, service, signed } = fixture();
  for (const [user, path] of [
    ['invalid', 'note.md'],
    [ownerA, '../note.md'],
    [ownerA, 'a\\..\\note.md'],
    [ownerA, ''],
    [ownerA, 'folder/'],
  ]) {
    for (const operation of [
      () => service.putObject({ userId: user, relativePath: path, content: '' }),
      () => service.getObjectText(user, path),
      () => service.getObjectBuffer(user, path),
      () => service.headObject(user, path),
      () => service.deleteObject(user, path),
      () => service.getPresignedDownloadUrl(user, path),
    ])
      await assert.rejects(operation, { status: 400 });
  }

  await assert.rejects(() => service.listObjects(ownerA, '..'), { status: 400 });
  assert.equal(client.calls.length, 0);
  assert.equal(signed.length, 0);
  for (const userId of [ownerA, ownerB]) {
    const result = await service.putObject({
      userId,
      relativePath: '/pessoal\\ação.md',
      content: 'ação',
    });
    assert.equal(result.r2Key, `${userId}/pessoal/ação.md`);
    assert.equal(result.contentHash, computeContentHash('ação'));
    assert.equal(client.calls.at(-1)?.input.ContentType, 'text/markdown; charset=utf-8');
  }
});
test('object reads preserve UTF8/binary/empty content and metadata, creation is conditional', async () => {
  const { client, service } = fixture();
  client.responses.push({ ETag: '"opaque"' });
  assert.deepEqual(
    await service.putObject({
      userId: ownerA,
      relativePath: 'a.md',
      content: binaryContent,
      createOnly: true,
    }),
    { r2Key: `${ownerA}/a.md`, etag: '"opaque"', contentHash: computeContentHash(binaryContent) },
  );
  assert.equal(client.calls[0].input.IfNoneMatch, '*');
  for (const content of ['ação\r\n', '']) {
    client.responses.push({ Body: objectBody(content) });
    assert.deepEqual(await service.getObjectText(ownerA, 'a.md'), {
      r2Key: `${ownerA}/a.md`,
      content,
      contentType: null,
      etag: null,
      lastModified: null,
    });
  }

  client.responses.push({ Body: objectBody(binaryContent) });
  assert.deepEqual(await service.getObjectBuffer(ownerA, 'a.md'), binaryContent);
  client.responses.push({ ContentLength: 0, LastModified: new Date('2026-12-02Z') });
  assert.deepEqual(await service.headObject(ownerA, 'a.md'), {
    size: 0,
    contentType: null,
    etag: null,
    lastModified: '2026-12-02T00:00:00.000Z',
  });
  await service.deleteObject(ownerA, 'a.md');
  service.onModuleDestroy();
  assert(client.destroyed);
});
test('missing objects differ from bucket/auth/network failures, and errors are sanitized', async () => {
  const { client, service } = fixture();
  for (const name of ['NotFound', 'NoSuchKey']) {
    client.responses.push(s3Error(name, 404));
    assert.equal(await service.headObject(ownerA, 'a.md'), null);
    client.responses.push(s3Error(name, 404));
    await assert.rejects(() => service.getObjectText(ownerA, 'a.md'), { status: 404 });
  }

  client.responses.push(s3Error('PreconditionFailed', 412));
  await assert.rejects(
    () =>
      service.putObject({ userId: ownerA, relativePath: 'a.md', content: '', createOnly: true }),
    { status: 409 },
  );
  for (const error of [
    s3Error('NoSuchBucket', 404),
    s3Error('AccessDenied', 403),
    s3Error('NetworkError', 500),
  ]) {
    client.responses.push(error);
    await assert.rejects(
      () => service.headObject(ownerA, 'a.md'),
      (e: unknown) =>
        e instanceof Error && 'status' in e && e.status === 503 && !e.message.includes('secret'),
    );
  }

  client.responses.push({});
  await assert.rejects(() => service.getObjectText(ownerA, 'a.md'), { status: 503 });
  client.responses.push({});
  await assert.rejects(() => service.headObject(ownerA, 'a.md'), { status: 503 });
});
test('pagination continues past ignored page and never escapes user prefix', async () => {
  const { client, service } = fixture();
  client.responses.push(
    {
      Contents: [
        { Key: `${ownerA}/.obsidian/a` },
        { Key: `${ownerA}/a.tmp` },
        { Key: `${ownerA}/b.conflict-copy.md` },
        { Key: `${ownerA}/folder/` },
      ],
      IsTruncated: true,
      NextContinuationToken: 'next',
    },
    { Contents: [{ Key: `${ownerA}/_anexos/x.png`, Size: 2 }], IsTruncated: false },
  );
  assert.deepEqual(await service.listObjects(ownerA), [
    {
      r2Key: `${ownerA}/_anexos/x.png`,
      relativePath: '_anexos/x.png',
      size: 2,
      etag: null,
      lastModified: null,
    },
  ]);
  assert.deepEqual(
    client.calls.map((c) => c.input.Prefix),
    [`${ownerA}/`, `${ownerA}/`],
  );
  assert.equal(client.calls[1].input.ContinuationToken, 'next');
  for (const response of [
    { IsTruncated: true },
    { Contents: [{ Key: `${ownerB}/secret.md`, Size: 1 }] },
    { Contents: [{ Key: `${ownerA}/a.md` }] },
  ]) {
    client.responses.push(response);
    await assert.rejects(() => service.listObjects(ownerA), { status: 503 });
  }

  client.responses.push(
    { IsTruncated: true, NextContinuationToken: 'repeat' },
    { IsTruncated: true, NextContinuationToken: 'repeat' },
  );
  await assert.rejects(() => service.listObjects(ownerA), { status: 503 });
});
test('presigner receives exact object and TTL; invalid TTL never signs', async () => {
  const { service, signed } = fixture();
  for (const ttl of [59, 86401, 1.5, NaN, null, '60'] as unknown as number[])
    await assert.rejects(() => service.getPresignedDownloadUrl(ownerA, 'a.md', ttl), {
      status: 400,
    });
  assert.equal(signed.length, 0);
  for (const ttl of [undefined, 60, 86400])
    await service.getPresignedDownloadUrl(ownerA, 'a.md', ttl);
  assert.deepEqual(
    signed,
    [900, 60, 86400].map((ttl) => ({
      input: { Bucket: 'synthetic-vault', Key: `${ownerA}/a.md` },
      ttl,
    })),
  );
});

test('invalid modification dates become sanitized storage failures', async () => {
  const { client, service } = fixture();
  client.responses.push({ ContentLength: 0, LastModified: new Date('bad') });
  await assert.rejects(() => service.headObject(ownerA, 'a.md'), { status: 503 });
  client.responses.push({ Body: objectBody('text'), LastModified: new Date('bad') });
  await assert.rejects(() => service.getObjectText(ownerA, 'a.md'), { status: 503 });
  client.responses.push({
    Contents: [{ Key: `${ownerA}/a.md`, Size: 0, LastModified: new Date('bad') }],
  });
  await assert.rejects(() => service.listObjects(ownerA), { status: 503 });
});

test('public key builder preserves physical vault root, normalizes paths and rejects traversal without I/O', () => {
  const { service, client } = fixture();
  assert.equal(
    service.buildKey(ownerA, '/Notas - Project Nexus/pessoal\\note.MD'),
    ownerA + '/Notas - Project Nexus/pessoal/note.MD',
  );
  assert.throws(() => service.buildKey(ownerA, '../a.md'), { status: 400 });
  assert.throws(() => service.buildKey('invalid', 'a.md'), { status: 400 });
  assert.equal(client.calls.length, 0);
});

test('conditional updates preserve exact strong ETag and distinguish safe conflicts from unknown outcomes', async () => {
  const { client: fake, service } = fixture();
  fake.responses.push({ ETag: '"next"' });
  await service.putObject({
    userId: ownerA,
    relativePath: 'pessoal/a.md',
    content: 'new',
    ifMatch: '"original"',
  });
  assert.equal(fake.calls[0].input.IfMatch, '"original"');
  assert.equal(fake.calls[0].input.IfNoneMatch, undefined);
  for (const ifMatch of ['*', 'W/"weak"', '', 'missing-quotes'])
    await assert.rejects(
      service.putObject({ userId: ownerA, relativePath: 'pessoal/a.md', content: 'new', ifMatch }),
    );
  await assert.rejects(
    service.putObject({
      userId: ownerA,
      relativePath: 'pessoal/a.md',
      content: 'new',
      ifMatch: '"old"',
      createOnly: true,
    }),
  );
  for (const attempts of [1, 2, undefined]) {
    fake.responses.push(
      Object.assign(s3Error('PreconditionFailed', 412), {
        $metadata: { httpStatusCode: 412, attempts },
      }),
    );
    await assert.rejects(
      service.putObject({
        userId: ownerA,
        relativePath: 'pessoal/a.md',
        content: 'new',
        ifMatch: '"old"',
      }),
      (error: unknown) =>
        error instanceof StorageConditionalConflict && error.retrySafe === (attempts === 1),
    );
  }
});

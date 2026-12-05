import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  StorageEnvSchema,
  parseStorageEnvironment,
  parseSeedEnvironment,
  parseDatabaseEnvironment,
} from '@nexus/shared';
import { storageEnv } from '../support/storage-fixtures';

test('optional vault root accepts canonical directories and rejects ambiguous or unsafe paths', () => {
  for (const root of [undefined, '', 'Notas - Project Nexus', 'Area/Nexus'])
    assert(StorageEnvSchema.safeParse({ ...storageEnv, R2_VAULT_ROOT: root }).success);
  for (const root of [
    '/Nexus',
    'Nexus/',
    'A//B',
    '../Nexus',
    'A/../B',
    '.obsidian',
    'A\\B',
    ' A',
    'A\nB',
  ])
    assert(!StorageEnvSchema.safeParse({ ...storageEnv, R2_VAULT_ROOT: root }).success);
});

test('R2 config is independently usable, validates boundaries and sanitizes secrets', () => {
  assert.equal(parseStorageEnvironment(storageEnv).R2_PRESIGNED_URL_TTL_SECONDS, 900);
  assert.equal(
    parseStorageEnvironment({ ...storageEnv, R2_PRESIGNED_URL_TTL_SECONDS: undefined })
      .R2_PRESIGNED_URL_TTL_SECONDS,
    900,
  );
  for (const ttl of [60, 86400])
    assert(
      StorageEnvSchema.safeParse({ ...storageEnv, R2_PRESIGNED_URL_TTL_SECONDS: ttl }).success,
    );
  for (const ttl of [59, 86401, 1.5, '', 'invalid'])
    assert(
      !StorageEnvSchema.safeParse({ ...storageEnv, R2_PRESIGNED_URL_TTL_SECONDS: ttl }).success,
    );
  for (const key of Object.keys(storageEnv).filter((k) => k !== 'R2_PRESIGNED_URL_TTL_SECONDS')) {
    assert(!StorageEnvSchema.safeParse({ ...storageEnv, [key]: undefined }).success);
  }

  assert.throws(
    () => parseStorageEnvironment({ ...storageEnv, R2_ENDPOINT: 'secret-invalid' }),
    (e: unknown) =>
      e instanceof Error &&
      e.message.includes('R2_ENDPOINT') &&
      !e.message.includes('secret-invalid'),
  );
  assert(
    parseSeedEnvironment({
      DATABASE_URL: 'postgresql://localhost/test',
      ALLOWED_EMAILS: 'a@example.test',
    }),
  );
  assert(parseDatabaseEnvironment({ DATABASE_URL: 'postgresql://localhost/test' }));
});

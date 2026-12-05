import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStorageEnvironment } from '@nexus/shared';
import { createR2Client } from '../../src/storage/storage-client.provider';
import { storageEnv } from '../support/storage-fixtures';

test('client uses explicit R2 configuration and can be constructed offline', async () => {
  const client = createR2Client(parseStorageEnvironment(storageEnv));
  try {
    assert.equal(await client.config.region(), 'auto');
    assert.equal(client.config.forcePathStyle, true);
    assert.equal((await client.config.credentials()).accessKeyId, storageEnv.R2_ACCESS_KEY_ID);
    assert.equal(await client.config.requestChecksumCalculation(), 'WHEN_REQUIRED');
    assert.equal(await client.config.responseChecksumValidation(), 'WHEN_REQUIRED');
  } finally {
    client.destroy();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  syncFileRequestSchema,
  syncAllRequestSchema,
  ingestionResultSchema,
  syncAllResultSchema,
  indexedDocumentListSchema,
} from '@nexus/shared';
import { ownerA } from '../support/storage-fixtures';

test('ingestion requests trim paths, default force, strip identity and reject coercion', () => {
  assert.deepEqual(syncFileRequestSchema.parse({ relativePath: ' a.MD ', userId: 'other' }), {
    relativePath: 'a.MD',
    force: false,
  });
  for (const input of [{ relativePath: ' ' }, { relativePath: 'a', force: 'true' }, {}])
    assert.equal(syncFileRequestSchema.safeParse(input).success, false);
  assert.deepEqual(syncAllRequestSchema.parse({ prefix: ' ', userId: 'other' }), {
    prefix: '',
    force: false,
  });
});
const result = {
  r2Key: ownerA + '/a.md',
  documentId: ownerA,
  action: 'indexed',
  totalChunks: 3,
  reusedChunks: 2,
  embeddedChunks: 1,
  durationMs: 0,
};
test('ingestion result and batch enforce action counts and nullability', () => {
  assert(ingestionResultSchema.safeParse(result).success);
  for (const invalid of [
    { ...result, totalChunks: 4 },
    { ...result, documentId: null },
    { ...result, durationMs: -1 },
    { ...result, action: 'ignored' },
    { ...result, action: 'skipped', reason: 'wrong', reusedChunks: 0, embeddedChunks: 0 },
  ])
    assert(!ingestionResultSchema.safeParse(invalid).success);
  assert(
    ingestionResultSchema.safeParse({
      ...result,
      action: 'failed',
      reason: 'safe',
      reusedChunks: 0,
      embeddedChunks: 0,
    }).success,
  );
  assert(
    syncAllResultSchema.safeParse({
      totalFiles: 1,
      indexed: 1,
      skipped: 0,
      ignored: 0,
      failed: 0,
      results: [result],
    }).success,
  );
  assert(
    !syncAllResultSchema.safeParse({
      totalFiles: 1,
      indexed: 0,
      skipped: 1,
      ignored: 0,
      failed: 0,
      results: [result],
    }).success,
  );
  assert.deepEqual(indexedDocumentListSchema.parse([]), []);
});

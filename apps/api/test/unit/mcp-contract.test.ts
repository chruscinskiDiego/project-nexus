import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  searchMemoryInputSchema,
  searchMemoryResultSchema,
  logWorkInputSchema,
  logWorkResultSchema,
  listProjectsInputSchema,
  listProjectsResultSchema,
  mcpToolErrorPayloadSchema,
} from '@nexus/shared';
test('MCP inputs trim, normalize environment and strictly enforce all public boundaries', () => {
  assert.deepEqual(
    searchMemoryInputSchema.parse({
      query: '  oi  ',
      environment: ' PESSOAL ',
      project: ' Nexus ',
    }),
    { query: 'oi', environment: 'pessoal', project: 'Nexus' },
  );
  for (const value of [
    { query: 'a' },
    { query: 'a'.repeat(1001) },
    { query: 'ok', userId: 'other' },
    { query: 'ok', limit: 21 },
    { query: 'ok', limit: 1.5 },
    { query: 'ok', minSimilarity: NaN },
    { query: 'ok', minSimilarity: Infinity },
    { query: 'ok', minSimilarity: -0.1 },
    { query: 'ok', environment: 'a'.repeat(61) },
    { query: 'ok', project: 'a'.repeat(101) },
    { query: 'ok', docType: 'invalid' },
  ])
    assert(!searchMemoryInputSchema.safeParse(value).success);
  for (const limit of [1, 20])
    assert(searchMemoryInputSchema.safeParse({ query: 'ok', limit, minSimilarity: 0 }).success);
  for (const date of ['0001-01-01', '0099-12-31', '2000-02-29', '2024-02-29', '9999-12-31'])
    assert(logWorkInputSchema.safeParse({ summary: 'abc', environment: 'pessoal', date }).success);
  for (const date of ['0000-01-01', '2026-02-30', '1900-02-29', '2026-13-01', '2026-04-31'])
    assert(!logWorkInputSchema.safeParse({ summary: 'abc', environment: 'pessoal', date }).success);
  for (const extra of [
    { summary: 'ab' },
    { summary: 'a'.repeat(8001) },
    { tags: [' '] },
    { tags: Array(21).fill('tag') },
    { r2Key: 'other' },
    { environment: '' },
  ])
    assert(
      !logWorkInputSchema.safeParse({ summary: 'abc', environment: 'pessoal', ...extra }).success,
    );
  assert(listProjectsInputSchema.safeParse({}).success);
  assert(!listProjectsInputSchema.safeParse({ tokenId: 'other' }).success);
});
test('MCP outputs enforce counts, nullable fields and the separate structured error contract', () => {
  assert(searchMemoryResultSchema.safeParse({ count: 0, matches: [] }).success);
  assert(!searchMemoryResultSchema.safeParse({ count: 1, matches: [] }).success);
  assert(!listProjectsResultSchema.safeParse({ allowedEnvironments: [], projects: [] }).success);
  assert(
    listProjectsResultSchema.safeParse({ allowedEnvironments: ['pessoal'], projects: [] }).success,
  );
  assert(
    !logWorkResultSchema.safeParse({
      r2Key: 'key',
      relativePath: 'note.md',
      date: '2026-02-30',
      environment: 'pessoal',
      project: null,
      createdNewFile: true,
      indexedChunks: -1,
    }).success,
  );
  assert(
    mcpToolErrorPayloadSchema.safeParse({
      error: {
        code: 'WRITE_OUTCOME_UNKNOWN',
        stage: 'write',
        message: 'Unknown',
        retryable: false,
        saved: null,
        indexed: false,
      },
    }).success,
  );
  assert(
    !mcpToolErrorPayloadSchema.safeParse({
      error: { code: 'invalid', stage: 'write', message: 'Unknown', retryable: false },
    }).success,
  );
});

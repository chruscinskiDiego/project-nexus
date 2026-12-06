import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EnvSchema,
  parseEnvironment,
  parseStorageEnvironment,
  parseDatabaseEnvironment,
  parseSeedEnvironment,
} from '@nexus/shared';
import { authEnv } from '../support/auth-fixtures';
const input = { ...authEnv, DATABASE_URL: 'postgresql://test:test@localhost/test' };
test('ingestion env requires Gemini and fixes vector dimension without changing reduced profiles', () => {
  assert.throws(() => parseEnvironment({ ...input, GEMINI_API_KEY: undefined }));
  const env = parseEnvironment(input);
  assert.equal(env.EMBEDDING_DIMENSIONS, 768);
  assert.equal(env.INGESTION_MAX_CHUNK_TOKENS, 512);
  assert.equal(env.INGESTION_EMBEDDING_BATCH_SIZE, 50);
  for (const [key, values] of Object.entries({
    EMBEDDING_DIMENSIONS: [767, 769, 768.1],
    INGESTION_MAX_CHUNK_TOKENS: [127, 2049, 128.1],
    INGESTION_EMBEDDING_BATCH_SIZE: [0, 101, 1.1],
    GEMINI_API_KEY: [''],
    EMBEDDING_MODEL: [''],
  }))
    for (const value of values) assert(!EnvSchema.safeParse({ ...input, [key]: value }).success);
  for (const value of [128, 2048])
    assert(EnvSchema.safeParse({ ...input, INGESTION_MAX_CHUNK_TOKENS: value }).success);
  for (const value of [1, 100])
    assert(EnvSchema.safeParse({ ...input, INGESTION_EMBEDDING_BATCH_SIZE: value }).success);
  assert(parseStorageEnvironment({ ...input, GEMINI_API_KEY: undefined }));
  assert(parseDatabaseEnvironment(input));
  assert(parseSeedEnvironment(input));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Genkit } from 'genkit';
import { ConfigService } from '@nestjs/config';
import { EmbeddingService } from './embedding.service';
import type { ConfiguredEmbedder } from './genkit.provider';
import { FakeGenkit, vector768 } from '../../test/support/ingestion-fixtures';
const ref = { name: 'fake' } as ConfiguredEmbedder;
function fixture() {
  const ai = new FakeGenkit();
  const service = new EmbeddingService(
    ai as unknown as Genkit,
    ref,
    new ConfigService({ EMBEDDING_DIMENSIONS: 768, INGESTION_EMBEDDING_BATCH_SIZE: 2 }),
  );

  return { ai, service };
}

test('embeddings use correct tasks, output dimension, logical batch boundaries and order', async () => {
  const { ai, service } = fixture();
  assert.deepEqual(await service.embedDocuments([]), []);
  assert.equal(ai.calls.length, 0);
  const result = await service.embedDocuments(['a', 'b', 'c', 'd', 'e']);
  assert.equal(result.length, 5);
  assert.deepEqual(
    ai.calls.map((c) => c.content),
    [['a', 'b'], ['c', 'd'], ['e']],
  );
  assert.equal(result[1][1], 1);
  for (const call of ai.calls)
    assert.deepEqual(call.options, { outputDimensionality: 768, taskType: 'RETRIEVAL_DOCUMENT' });
  assert.equal((await service.embedQuery('query')).length, 768);
  assert.equal(ai.calls.at(-1)?.options?.taskType, 'RETRIEVAL_QUERY');
});
test('L2 normalizes raw vectors and rejects dimension/cardinality/nonfinite/zero responses', async () => {
  const { ai, service } = fixture();
  ai.embedMany = async () => [{ embedding: vector768().map((v) => v * 8) }];
  assert.equal((await service.embedDocuments(['a']))[0][0], 1);
  for (const vector of [
    [],
    [1],
    Array(768).fill(0),
    [NaN, ...Array(767).fill(1)],
    [Infinity, ...Array(767).fill(1)],
  ]) {
    ai.embedMany = async () => [{ embedding: vector }];
    await assert.rejects(() => service.embedDocuments(['a']));
  }

  ai.embedMany = async () => [];
  await assert.rejects(() => service.embedDocuments(['a']));
  ai.embed = async () => [];
  await assert.rejects(() => service.embedQuery('query'));
  const fail = fixture();
  fail.ai.fail = true;
  await assert.rejects(
    () => fail.service.embedDocuments(['a']),
    (e: Error) => !e.message.includes('secret'),
  );
});
test('a later logical batch failure never returns the earlier batch as a partial success', async () => {
  const { ai, service } = fixture();
  let groups = 0;
  ai.embedMany = async (input) => {
    groups++;
    if (groups === 2) throw new Error('secret later batch');

    return input.content.map(() => ({ embedding: vector768() }));
  };

  await assert.rejects(() => service.embedDocuments(['a', 'b', 'c']), {
    message: 'Embedding generation failed',
  });
  assert.equal(groups, 2);
});

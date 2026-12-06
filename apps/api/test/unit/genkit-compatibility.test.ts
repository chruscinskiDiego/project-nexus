import { createIngestDocumentFlow } from '../../src/ingestion/ingest-document.flow';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGenkitRuntime } from '../../src/ai/genkit.provider';
import { ownerA } from '../support/storage-fixtures';
test('shared alias schemas compile and validate a real Genkit flow without remote models', async () => {
  const { genkit } = await loadGenkitRuntime();
  const ai = genkit({ plugins: [] });
  try {
    const flow = createIngestDocumentFlow(ai, async (input) => ({
      r2Key: input.userId + '/' + input.relativePath,
      documentId: null,
      action: 'ignored' as const,
      reason: 'non-markdown-file',
      totalChunks: 0,
      reusedChunks: 0,
      embeddedChunks: 0,
      durationMs: 0,
    }));
    assert.equal(
      (await flow({ userId: ownerA, relativePath: 'image.png', force: false })).action,
      'ignored',
    );
    await assert.rejects(() => flow({ userId: 'invalid', relativePath: 'x', force: false }));
    const action = await ai.registry.lookupAction('/flow/ingestDocument');
    assert(action);
    assert(action.__action.inputSchema);
  } finally {
    await ai.stopServers();
  }
});

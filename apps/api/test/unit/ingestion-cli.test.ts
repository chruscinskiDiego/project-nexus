import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIngestionArgs,
  runIngestion,
  type IngestionRuntime,
} from '../../src/scripts/run-ingestion';
import { ownerA } from '../support/storage-fixtures';
const ignored = {
  r2Key: ownerA + '/image.png',
  documentId: null,
  action: 'ignored' as const,
  reason: 'non-markdown-file',
  totalChunks: 0,
  reusedChunks: 0,
  embeddedChunks: 0,
  durationMs: 0,
};
test('CLI strict selection, duplicate flags and UUID validation precede resource creation', async () => {
  for (const args of [
    [],
    ['--user-id', ownerA],
    ['--user-id', 'invalid', '--all'],
    ['--user-id', ownerA, '--all', '--file', 'a'],
    ['--user-id', ownerA, '--all', '--all'],
    ['--user-id', ownerA, '--all', '--unknown'],
    ['--user-id', ownerA, '--all', 'positional'],
  ])
    assert.throws(() => parseIngestionArgs(args));
  assert.deepEqual(parseIngestionArgs(['--user-id', ownerA, '--file', 'a.md', '--force']), {
    userId: ownerA,
    file: 'a.md',
    all: false,
    force: true,
  });
  let created = false;
  const code = await runIngestion(
    [],
    async () => {
      created = true;
      throw new Error('never');
    },
    { loadEnv: () => {}, write: () => {}, error: () => {} },
  );
  assert.equal(code, 1);
  assert.equal(created, false);
});
test('CLI closes on success, failed actions, partial infrastructure errors and close failure', async () => {
  const outputs: unknown[] = [];
  const errors: string[] = [];
  let closed = 0;
  let fail = false;
  let closeFail = false;
  let active = true;
  const runtime: IngestionRuntime = {
    validateUser: async () => {
      if (!active) throw new Error('User unavailable');
    },
    service: {
      ingestFile: async () => {
        if (fail) throw Object.assign(new Error('secret'), { partialResults: [ignored] });

        return ignored;
      },
      syncAllForUser: async () => ({
        totalFiles: 0,
        indexed: 0,
        skipped: 0,
        ignored: 0,
        failed: 0,
        results: [],
      }),
    },
    close: async () => {
      closed++;
      if (closeFail) throw new Error('secret close');
    },
  };
  const io = {
    loadEnv: () => {},
    write: (value: unknown) => {
      outputs.push(value);
    },
    error: (message: string) => {
      errors.push(message);
    },
  };
  const args = ['--user-id', ownerA, '--file', 'image.png'];
  assert.equal(await runIngestion(args, async () => runtime, io), 0);
  assert.equal(closed, 1);
  assert.deepEqual(outputs[0], ignored);
  fail = true;
  assert.equal(await runIngestion(args, async () => runtime, io), 1);
  assert.equal(closed, 2);
  assert.deepEqual(outputs.at(-1), { completed: false, results: [ignored] });
  assert(!errors.join('').includes('secret'));
  fail = false;
  closeFail = true;
  assert.equal(await runIngestion(args, async () => runtime, io), 1);
  active = false;
  closeFail = false;
  assert.equal(await runIngestion(args, async () => runtime, io), 1);
  assert.equal(closed, 4);
});

test('CLI reports a diagnosed failed action as exit one and still closes normally', async () => {
  let closed = false;
  let written: unknown;
  const result = { ...ignored, action: 'failed' as const, reason: 'Embedding generation failed' };
  const code = await runIngestion(
    ['--user-id', ownerA, '--file', 'a.md'],
    async () => ({
      service: {
        ingestFile: async () => result,
        syncAllForUser: async () => ({
          totalFiles: 0,
          indexed: 0,
          skipped: 0,
          ignored: 0,
          failed: 0,
          results: [],
        }),
      },
      validateUser: async () => {},
      close: async () => {
        closed = true;
      },
    }),
    {
      loadEnv: () => {},
      write: (value) => {
        written = value;
      },
      error: () => {},
    },
  );
  assert.equal(code, 1);
  assert.deepEqual(written, result);
  assert(closed);
});

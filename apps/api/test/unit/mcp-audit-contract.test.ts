import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withToolClient } from '../support/mcp-client';
test('dispatcher attempts exactly one audit for invalid arguments and output, and preserves primary errors', async () => {
  await withToolClient(
    { searchMemory: async () => ({ count: 1, matches: [] }) },
    async ({ client, audits, calls }) => {
      const badInput = await client.callTool({ name: 'search_memory', arguments: { query: 42 } });
      assert.equal(badInput.isError, true);
      assert.equal(calls.length, 0);
      const badOutput = await client.callTool({
        name: 'search_memory',
        arguments: { query: 'valid' },
      });
      assert.equal(badOutput.isError, true);
      assert.equal(audits.length, 2);
      assert(
        audits.every(
          (args) =>
            args[3].isError &&
            args[3].resultCount === 0 &&
            Number.isInteger(args[4]) &&
            args[4] >= 0,
        ),
      );
    },
    true,
  );
});

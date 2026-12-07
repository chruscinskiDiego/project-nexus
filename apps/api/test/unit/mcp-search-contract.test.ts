import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withToolClient } from '../support/mcp-client';
import { mcpContext } from '../support/mcp-fixtures';
test('search result is validated and serialized equally with all nullable metadata', async () => {
  await withToolClient(
    {
      searchMemory: async () => ({
        count: 1,
        matches: [
          {
            documentId: mcpContext.userId,
            title: 'Note',
            r2Key: mcpContext.userId + '/pessoal/note.md',
            environment: 'pessoal',
            project: null,
            docType: 'note',
            docDate: null,
            headingPath: null,
            content: 'Memory',
            similarity: 0.75,
          },
        ],
      }),
    },
    async ({ client }) => {
      const result = CallToolResultSchema.parse(
        await client.callTool({ name: 'search_memory', arguments: { query: 'Memory' } }),
      );
      assert.equal(result.isError, false);
      assert.deepEqual(
        result.structuredContent,
        JSON.parse(result.content[0].type === 'text' ? result.content[0].text : 'null'),
      );
    },
  );
  await withToolClient(
    { searchMemory: async () => ({ count: 1, matches: [] }) },
    async ({ client }) =>
      assert.equal(
        (await client.callTool({ name: 'search_memory', arguments: { query: 'Memory' } })).isError,
        true,
      ),
  );
});

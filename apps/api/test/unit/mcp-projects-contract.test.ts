import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { withToolClient } from '../support/mcp-client';
test('project contract keeps authorized environments for filtered empty results and rejects extras', async () => {
  await withToolClient({}, async ({ client, calls }) => {
    const result = CallToolResultSchema.parse(
      await client.callTool({ name: 'list_projects', arguments: { environment: ' PESSOAL ' } }),
    );
    assert.equal(result.isError, false);
    assert.deepEqual(result.structuredContent, {
      allowedEnvironments: ['pessoal', 'profissional'],
      projects: [],
    });
    assert.deepEqual(
      result.structuredContent,
      JSON.parse(result.content[0].type === 'text' ? result.content[0].text : 'null'),
    );
    assert.equal(
      (await client.callTool({ name: 'list_projects', arguments: { userId: 'other' } })).isError,
      true,
    );
    assert.equal(calls.length, 1);
  });
});

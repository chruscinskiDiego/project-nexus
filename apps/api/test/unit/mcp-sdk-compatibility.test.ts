import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { withToolClient } from '../support/mcp-client';
test('SDK 1.32.2 discovers shared Zod4 contracts and audits invalid inputs before domain execution', async () => {
  await withToolClient({}, async ({ client, audits, calls }) => {
    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((tool) => tool.name).sort(), [
      'list_projects',
      'log_work',
      'search_memory',
    ]);
    assert(tools.tools.every((tool) => tool.inputSchema && tool.outputSchema));
    const success = CallToolResultSchema.parse(
      await client.callTool({ name: 'list_projects', arguments: {} }),
    );
    assert.equal(success.isError, false);
    assert.deepEqual(
      success.structuredContent,
      JSON.parse(success.content[0].type === 'text' ? success.content[0].text : 'null'),
    );
    const bad = await client.callTool({
      name: 'search_memory',
      arguments: { query: 42, userId: 'secret' },
    });
    assert.equal(bad.isError, true);
    assert.equal(calls.length, 1);
    assert.equal(audits.length, 2);
    const absent = await client.callTool({ name: 'list_projects' });
    assert.equal(absent.isError, false);
    await assert.rejects(client.callTool({ name: 'unknown', arguments: {} }));
  });
});
test('SDK dispatcher rejects output mismatches and preserves result when audit fails', async () => {
  await withToolClient(
    { listProjects: async () => ({ allowedEnvironments: [], projects: [] }) },
    async ({ client }) => {
      const result = await client.callTool({ name: 'list_projects', arguments: {} });
      assert.equal(result.isError, true);
      assert(!result.structuredContent);
    },
  );
  await withToolClient(
    {},
    async ({ client }) =>
      assert.equal(
        (await client.callTool({ name: 'list_projects', arguments: {} })).isError,
        false,
      ),
    true,
  );
});

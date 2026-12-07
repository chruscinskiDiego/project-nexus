import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ServiceUnavailableException } from '@nestjs/common';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { McpTokenGuard } from '../../src/auth/guards/mcp-token.guard';
import { withMcpApp, rpcBody } from '../support/mcp-app';
test(
  'MCP HTTP authenticates every request and supports stateless handshake, policies and exact discovery',
  { timeout: 90000 },
  async () => {
    await withMcpApp(async (f) => {
      assert.equal(
        (
          await f.call('initialize', {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'test', version: '1' },
          })
        ).status,
        200,
      );
      const notified = await f.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
      assert.equal(notified.status, 202);
      assert.equal(await notified.text(), '');
      const listed = await f.call('tools/list', {});
      assert.equal(listed.headers.get('mcp-session-id'), null);
      assert.equal(listed.headers.get('cache-control'), 'no-store');
      const data = await listed.json();
      assert.equal(data.result.tools.length, 3);
      for (const token of [null, f.webJwt, f.expired, f.revoked, f.inactive, 'nxs_live_invalid'])
        assert.equal((await f.post(rpcBody('tools/list'), token)).status, 401);
      for (const method of ['GET', 'DELETE']) {
        const res = await f.request(method);
        assert.equal(res.status, 405);
        assert.equal(res.headers.get('allow'), 'POST');
        assert.equal((await f.request(method, null)).status, 401);
      }

      for (const [headers, expected] of [
        [{ Accept: 'application/json' }, 406],
        [{ 'Content-Type': 'text/plain' }, 415],
        [{ 'MCP-Protocol-Version': 'unsupported' }, 400],
        [{ Origin: 'https://evil.test' }, 403],
      ] as const)
        assert.equal((await f.post(rpcBody('tools/list'), f.token, headers)).status, expected);
      assert.equal((await f.post([rpcBody('tools/list')])).status, 400);
      assert.equal((await f.post({ nope: true })).status, 400);
      assert.equal((await f.post('invalid-json')).status, 400);
      assert.equal((await f.post({ data: 'x'.repeat(150000) })).status, 413);
      const task = await f.call('tools/call', {
        name: 'list_projects',
        arguments: {},
        task: { ttl: 1000 },
      });
      assert((await task.json()).error);
      const meta = await f.call('tools/call', {
        name: 'list_projects',
        arguments: {},
        _meta: { progressToken: 'test' },
      });
      assert.equal((await meta.json()).result.isError, false);
      const other = await f.post(
        rpcBody('tools/call', { name: 'list_projects', arguments: {} }),
        f.otherToken,
      );
      assert.deepEqual((await other.json()).result.structuredContent.allowedEnvironments, [
        'other',
      ]);
      const client = new Client({ name: 'spec005-http-client', version: '1' });
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL(f.url + '/mcp'), {
            requestInit: { headers: { Authorization: `Bearer ${f.token}` } },
          }),
        );
        assert.equal((await client.listTools()).tools.length, 3);
        assert.equal(
          (await client.callTool({ name: 'list_projects', arguments: {} })).isError,
          false,
        );
      } finally {
        await client.close();
      }

      await f.db.pool.query('UPDATE mcp_tokens SET is_active=false WHERE id=$1', [f.tokenId]);
      assert.equal((await f.post(rpcBody('tools/list'), f.token)).status, 401);
      const unavailable = mock.method(McpTokenGuard.prototype, 'canActivate', async () => {
        throw new ServiceUnavailableException('Service unavailable');
      });
      try {
        assert.equal((await f.post(rpcBody('tools/list'))).status, 503);
      } finally {
        unavailable.mock.restore();
      }
    });
  },
);

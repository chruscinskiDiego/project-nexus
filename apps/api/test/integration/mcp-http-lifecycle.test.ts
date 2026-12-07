import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { McpServerFactory } from '../../src/mcp/mcp-server.factory';
import { withMcpApp } from '../support/mcp-app';
test(
  'MCP lifecycle cleans each request once, including connect failure, without closing application pools',
  { timeout: 90000 },
  async () => {
    await withMcpApp(async (f) => {
      const factory = f.app.get(McpServerFactory);
      const create = factory.createServer.bind(factory);
      let closes = 0;
      const override = mock.method(
        factory,
        'createServer',
        (...args: Parameters<typeof create>) => {
          const server = create(...args);
          const close = server.close.bind(server);
          mock.method(server, 'close', async () => {
            closes++;
            await close();
          });
          mock.method(server, 'connect', async () => {
            throw new Error('sensitive bootstrap failure');
          });

          return server;
        },
      );
      const failed = await f.call('tools/list');
      assert.equal(failed.status, 500);
      assert(!(await failed.text()).includes('sensitive'));
      override.mock.restore();
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(closes, 1);
      assert.equal((await f.call('tools/list')).status, 200);
      assert.equal((await f.db.pool.query('SELECT 1 AS alive')).rows[0].alive, 1);
    });
  },
);

test('cleanup remains idempotent across repeated finish/close, handle failures and committed headers', async () => {
  const { EventEmitter } = await import('node:events');
  const { ConfigService } = await import('@nestjs/config');
  const { McpController } = await import('../../src/mcp/mcp.controller.js');
  const { mcpContext } = await import('../support/mcp-fixtures.js');
  const { emptyExecutor } = await import('../support/mcp-client.js');
  for (const mode of ['finish', 'failure', 'committed', 'disconnect']) {
    const factory = new McpServerFactory(emptyExecutor, { recordInvocation: async () => {} });
    const server = factory.createServer(mcpContext);
    const transport = factory.createTransport();
    let serverCloses = 0,
      transportCloses = 0,
      responses = 0;
    const response = Object.assign(new EventEmitter(), {
      headersSent: mode === 'committed',
      destroyed: mode === 'disconnect',
      status: () => response,
      json: () => {
        responses++;
        response.headersSent = true;
        response.emit('finish');

        return response;
      },
    });
    const mocks = [
      mock.method(factory, 'createServer', () => server),
      mock.method(factory, 'createTransport', () => transport),
      mock.method(server, 'connect', async () => {}),
      mock.method(server, 'close', async () => {
        serverCloses++;
      }),
      mock.method(transport, 'close', async () => {
        transportCloses++;
      }),
      mock.method(transport, 'handleRequest', async () => {
        if (mode === 'finish') {
          response.headersSent = true;
          response.emit('finish');
          response.emit('close');
          response.emit('finish');
        } else {
          if (mode === 'disconnect') response.emit('close');
          throw new Error('sensitive transport error');
        }
      }),
    ];
    try {
      const controller = new McpController(
        factory,
        new ConfigService({ GOOGLE_CALLBACK_URL: 'https://nexus.example.test/callback' }),
      );
      await controller.post(
        { rawHeaders: ['Host', 'nexus.example.test'], body: {} } as import('express').Request,
        response as unknown as import('express').Response,
        mcpContext,
      );
      assert.equal(serverCloses, 1);
      assert.equal(transportCloses, 1);
      assert.equal(responses, mode === 'failure' ? 1 : 0);
    } finally {
      mocks.forEach((fn) => fn.mock.restore());
    }
  }
});

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createDiaryFixture } from '../support/mcp-diary';
import { createMcpApp, rpcBody } from '../support/mcp-app';
import { emptyExecutor } from '../support/mcp-client';
import { McpDailyLockService, createDailyLockPool } from '../../src/mcp/mcp-daily-lock.service';
import { McpToolError } from '../../src/mcp/mcp-tool.error';
import { McpToolsService } from '../../src/mcp/mcp-tools.service';
test(
  'two Nest contexts serialize each diary through indexing and allow a different diary concurrently',
  { timeout: 90000 },
  async () => {
    const f = await createDiaryFixture();
    const locks2 = new McpDailyLockService(createDailyLockPool(f.db.url));
    const tools2 = new McpToolsService(
      f.orm,
      f.embeddings,
      f.config,
      f.storage,
      f.parser,
      f.ingestion,
      locks2,
    );
    const second = await createMcpApp(f.db.url, {
      ...emptyExecutor,
      logWork: (ctx, input) => tools2.logWork(ctx, input),
    });
    const input = {
      environment: 'pessoal',
      date: '2099-02-01',
      summary: 'First concurrent control',
    };
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reached = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const original = f.ingestion.ingestFile.bind(f.ingestion);
    let calls = 0;
    const stub = mock.method(
      f.ingestion,
      'ingestFile',
      async (...args: Parameters<typeof original>) => {
        if (++calls === 1) {
          entered();
          await gate;
        }

        return original(...args);
      },
    );
    const callSecond = async (arguments_: Record<string, unknown>) =>
      (
        await (
          await fetch(second.url + '/mcp', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${f.token}`,
              'Content-Type': 'application/json',
              Accept: 'application/json, text/event-stream',
              'MCP-Protocol-Version': '2025-11-25',
            },
            body: JSON.stringify(
              rpcBody('tools/call', { name: 'log_work', arguments: arguments_ }),
            ),
          })
        ).json()
      ).result;
    let first: Promise<unknown> | undefined;
    try {
      first = f.tools.logWork(f.ctx, input);
      await reached;
      const count = f.s3.calls.length;
      const busy = await callSecond({ ...input, summary: 'Second concurrent control' });
      assert.equal(busy.isError, true);
      assert.equal(JSON.parse(busy.content[0].text).error.code, 'DAILY_LOG_BUSY');
      assert.equal(f.s3.calls.length, count);
      const different = await callSecond({
        ...input,
        date: '2099-02-02',
        summary: 'Independent diary control',
      });
      assert.equal(different.isError, false);
      release();
      await first;
      const next = await callSecond({ ...input, summary: 'Second concurrent control' });
      assert.equal(next.isError, false);
      const key = f.storage.buildKey(
        f.owner,
        f.parser.buildDailyLogRelativePath('pessoal', input.date),
      );
      const content = f.s3.objects.get(key)!.content;
      assert(content.includes('First concurrent control'));
      assert(content.includes('Second concurrent control'));
      const indexed = await f.tools.searchMemory(f.ctx, {
        query: 'Second concurrent control',
        environment: 'pessoal',
      });
      assert(
        indexed.matches.some(
          (m) => m.r2Key === key && m.content.includes('Second concurrent control'),
        ),
      );
    } finally {
      release();
      await first?.catch(() => {});
      stub.mock.restore();
      await locks2.onApplicationShutdown();
      await second.app.close();
      await f.close();
    }
  },
);

test(
  'lost lock connection after a confirmed PUT returns saved state and prevents ingestion',
  { timeout: 90000 },
  async () => {
    const f = await createDiaryFixture();
    let ingested = 0;
    const stub = mock.method(f.ingestion, 'ingestFile', async () => {
      ingested++;
      throw new Error('must not reach ingestion');
    });
    f.s3.beforePut = async () => {
      f.s3.beforePut = undefined;
      await f.db.pool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=current_database() AND application_name='nexus-mcp-daily-locks'",
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
    };

    try {
      await assert.rejects(
        f.tools.logWork(f.ctx, {
          summary: 'Saved with lost lock',
          environment: 'pessoal',
          date: '2099-03-01',
        }),
        (error: unknown) =>
          error instanceof McpToolError &&
          error.payload.error.code === 'DAILY_LOCK_LOST' &&
          error.payload.error.saved === true &&
          error.payload.error.indexed === false,
      );
      assert.equal(ingested, 0);
      assert.equal(f.s3.objects.size, 1);
    } finally {
      stub.mock.restore();
      await f.close();
    }
  },
);

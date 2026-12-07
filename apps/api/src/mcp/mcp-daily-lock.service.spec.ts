import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Pool } from 'pg';
import { McpDailyLockService } from './mcp-daily-lock.service';
import { mcpContext } from '../../test/support/mcp-fixtures';
test('daily lock uses one session, nonblocking acquisition, safe release/destruction and shutdown', async () => {
  let locked = true,
    unlock = true,
    ended = false;
  const releases: boolean[] = [],
    queries: { text: string; values: unknown[] }[] = [];
  const client = Object.assign(new EventEmitter(), {
    query: async (text: string, values: unknown[]) => {
      queries.push({ text, values });

      return { rows: [text.includes('pg_try') ? { locked } : { unlocked: unlock }] };
    },
    release: (destroy = false) => releases.push(destroy),
  });
  const pool = {
    connect: async () => client,
    end: async () => {
      ended = true;
    },
  };
  const service = new McpDailyLockService(pool as unknown as Pool);
  const key = mcpContext.userId + '/pessoal/diario/2026/2026-12-06.md';
  assert.equal(
    await service.withDailyLock(mcpContext.userId, key, async (held) => {
      held();

      return 'ok';
    }),
    'ok',
  );
  assert(queries[0].text.includes('pg_try_advisory_lock'));
  assert(queries[1].text.includes('pg_advisory_unlock'));
  assert.deepEqual(queries[0].values, queries[1].values);
  assert.deepEqual(releases, [false]);
  locked = false;
  await assert.rejects(
    service.withDailyLock(mcpContext.userId, key, async () => assert.fail()),
    /busy/,
  );
  locked = true;
  unlock = false;
  await service.withDailyLock(mcpContext.userId, key, async () => 'saved');
  assert.equal(releases.at(-1), true);
  await assert.rejects(
    service.withDailyLock(mcpContext.userId, key, async (held) => {
      client.emit('error', new Error('sensitive'));
      held();
    }),
    /lost/,
  );
  assert.equal(releases.at(-1), true);
  await service.onApplicationShutdown();
  assert(ended);
});

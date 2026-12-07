import { MCP_DAILY_LOCK_POOL } from '../../src/mcp/mcp-daily-lock.service';
import '../support/install-auth-env';
import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import { DatabaseModule } from '../../src/database/database.module';
import { DRIZZLE_DB, PG_POOL } from '../../src/database/database.provider';

test('global DI resolves without connecting; app.close ends domain and dedicated lock pools', async () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://fixture:fixture@127.0.0.1:5432/fixture';
  try {
    const { AppModule } = await import('../../src/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication({ logger: false });
    const pool = app.get<Pool>(PG_POOL);
    const lockPool = app.get<Pool>(MCP_DAILY_LOCK_POOL);
    try {
      await app.init();
      assert.strictEqual(app.get(PG_POOL), pool);
      assert.strictEqual(app.get(DRIZZLE_DB), app.get(DRIZZLE_DB));
      assert.equal(pool.totalCount, 0);
    } finally {
      await app.close();
    }

    await assert.rejects(pool.query('SELECT 1'), /Cannot use a pool after calling end/);
    await assert.rejects(lockPool.query('SELECT 1'), /Cannot use a pool after calling end/);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});

test('shutdown waits for the asynchronous pool end operation', async () => {
  let finish!: () => void;
  let calls = 0;
  let completed = false;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const pool = {
    end: () => {
      calls++;

      return pending;
    },
  } as unknown as Pool;
  const module = new DatabaseModule(pool);
  const shutdown = module.onApplicationShutdown().then(() => {
    completed = true;
  });
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(completed, false);
  finish();
  await shutdown;
  assert.equal(completed, true);
});

import { MCP_DAILY_LOCK_POOL, createDailyLockPool } from '../../src/mcp/mcp-daily-lock.service';
import '../support/install-auth-env';
import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { parseDatabaseEnvironment, HealthResponseSchema } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { AppModule } from '../../src/app.module';
import { PG_POOL, createDatabasePool } from '../../src/database/database.provider';
import { createTestDatabase } from '../support/test-database';

loadRootEnv();
const admin = parseDatabaseEnvironment(process.env).DATABASE_URL;

test(
  'real HTTP: missing extension, migrated database and rejected credentials',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(admin);
    const pool = createDatabasePool(db.url);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PG_POOL)
      .useValue(pool)
      .overrideProvider(MCP_DAILY_LOCK_POOL)
      .useValue(createDailyLockPool(db.url))
      .compile();
    const app = module.createNestApplication({ logger: false });
    try {
      await app.listen(0, '127.0.0.1');
      const endpoint = `${await app.getUrl()}/health`;
      let response = await fetch(endpoint);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).reason, 'PGVECTOR_MISSING');
      await db.migrate();
      response = await fetch(endpoint);
      assert.equal(response.status, 200);
      const body = HealthResponseSchema.parse(await response.json());
      assert.equal(
        body.pgvectorVersion,
        (await db.pool.query("SELECT extversion FROM pg_extension WHERE extname='vector'")).rows[0]
          .extversion,
      );
      assert(pool.totalCount > 0);
    } finally {
      await app.close();
      assert.equal(pool.totalCount, 0);
      await db.close();
    }

    const rejected = new URL(admin);
    rejected.username = 'nexus_missing_role';
    rejected.password = 'not-a-secret-fixture';
    const badPool = createDatabasePool(rejected.href);
    const badModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PG_POOL)
      .useValue(badPool)
      .overrideProvider(MCP_DAILY_LOCK_POOL)
      .useValue(createDailyLockPool(rejected.href))
      .compile();
    const badApp = badModule.createNestApplication({ logger: false });
    try {
      await badApp.listen(0, '127.0.0.1');
      const started = Date.now();
      const response = await fetch(`${await badApp.getUrl()}/health`, {
        signal: AbortSignal.timeout(10000),
      });
      assert.equal(response.status, 503);
      assert(Date.now() - started < 10000);
      const body = HealthResponseSchema.parse(await response.json());
      assert.equal(body.status, 'error');
      if (body.status === 'error') assert.equal(body.reason, 'DATABASE_UNAVAILABLE');
      assert(!JSON.stringify(body).includes('not-a-secret-fixture'));
    } finally {
      await badApp.close();
    }
  },
);

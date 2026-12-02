import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HealthService } from '../../src/health/health.service';
import type { DrizzleDb } from '../../src/database/database.provider';
import { HealthResponseSchema } from '@nexus/shared';

function double(version: string | undefined, failure = false) {
  let calls = 0;
  const db = {
    execute: async () => {
      calls++;
      if (failure) throw new Error('postgresql://secret:password@private-host/nexus');

      return {
        rows:
          calls % 2 ? [{ '?column?': 1 }] : version === undefined ? [] : [{ extversion: version }],
      };
    },
  };

  return {
    db: db as unknown as DrizzleDb,
    calls: () => calls,
    fail: () => {
      failure = true;
    },
  };
}

test('checks both queries per call and uses numeric version ordering', async () => {
  for (const version of ['0.8.0', '0.8.1', '0.10.0', '1.0.0']) {
    const fake = double(version);
    const service = new HealthService(fake.db);
    for (let i = 0; i < 2; i++) {
      const result = await service.check();
      assert.deepEqual(result, { status: 'ok', database: 'connected', pgvectorVersion: version });
      assert(HealthResponseSchema.safeParse(result).success);
    }

    assert.equal(fake.calls(), 4);
  }
});

test('rejects absent, older and malformed versions without false positives', async () => {
  for (const version of [
    undefined,
    '0.7.4',
    '0.8',
    'unknown',
    '0.8.0-beta',
    '999999999999999999.0.0',
  ]) {
    const result = await new HealthService(double(version).db).check();
    assert.equal(result.status, 'error');
    if (result.status === 'error')
      assert.equal(
        result.reason,
        version === undefined ? 'PGVECTOR_MISSING' : 'PGVECTOR_UNSUPPORTED',
      );
    assert(HealthResponseSchema.safeParse(result).success);
  }
});

test('sanitizes query failures, including a dependency lost after an earlier successful call', async () => {
  const fake = double('0.8.0');
  const service = new HealthService(fake.db);
  assert.equal((await service.check()).status, 'ok');
  fake.fail();
  const result = await service.check();
  assert.deepEqual(result, {
    status: 'error',
    database: 'disconnected',
    pgvectorVersion: null,
    reason: 'DATABASE_UNAVAILABLE',
    message: 'Database unavailable',
  });
  assert(!JSON.stringify(result).includes('password'));
});

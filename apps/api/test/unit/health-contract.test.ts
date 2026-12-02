import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { HealthController } from '../../src/health/health.controller';
import { HealthService } from '../../src/health/health.service';
import { HealthResponseSchema } from '@nexus/shared';
import { request } from '../support/http';

const examples = [
  { status: 'ok', database: 'connected', pgvectorVersion: '0.8.1' },
  {
    status: 'error',
    database: 'disconnected',
    pgvectorVersion: null,
    reason: 'DATABASE_UNAVAILABLE',
    message: 'Database unavailable',
  },
  {
    status: 'error',
    database: 'connected',
    pgvectorVersion: null,
    reason: 'PGVECTOR_MISSING',
    message: 'pgvector extension is not installed',
  },
  {
    status: 'error',
    database: 'connected',
    pgvectorVersion: '0.7.4',
    reason: 'PGVECTOR_UNSUPPORTED',
    message: 'pgvector version is unsupported',
  },
];

test('HTTP health contract: body, status, header and anonymous access', async () => {
  let body = examples[0];
  const module = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [{ provide: HealthService, useValue: { check: async () => body } }],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  try {
    await app.init();
    const server = app.getHttpServer();
    for (const example of examples) {
      body = example;
      const response = await request(server, '/health');
      assert.equal(response.status, body.status === 'ok' ? 200 : 503);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.match(String(response.headers['content-type'] ?? ''), /application\/json/);
      const actual: unknown = response.body;
      assert.deepEqual(actual, body);
      assert(HealthResponseSchema.safeParse(actual).success);
    }

    for (const path of ['/', '/documents', '/mcp', '/tokens', '/graph'])
      assert.equal((await request(server, path)).status, 404);
  } finally {
    await app.close();
  }
});

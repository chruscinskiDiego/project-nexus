import { test } from 'node:test';
import assert from 'node:assert/strict';
import { McpAuditService } from './mcp-audit.service';
import type { DrizzleDb } from '../database/database.provider';
import { mcpContext } from '../../test/support/mcp-fixtures';
test('audit allowlists and masks arguments even when invalid, and catches secondary INSERT failures', async () => {
  const inserted: Record<string, unknown>[] = [];
  let fail = false;
  const db = {
    insert: () => ({
      values: async (value: Record<string, unknown>) => {
        inserted.push(value);
        if (fail) throw new Error('sensitive database error');
      },
    }),
  };
  const service = new McpAuditService(db as unknown as DrizzleDb);
  const secret = 'nxs_live_' + 'a'.repeat(64);
  await service.recordInvocation(
    mcpContext,
    'log_work',
    {
      summary:
        'prefix' +
        secret +
        ' Bearer sensitive-token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.signature AIza' +
        'a'.repeat(35) +
        ' ' +
        'x'.repeat(5000),
      environment: 'pessoal',
      tags: Array(30).fill('tag'),
      unknown: secret,
      userId: secret,
      headers: { Authorization: secret },
    },
    { isError: true, resultCount: 0 },
    12,
  );
  const row = inserted[0];
  const payload = row.payload as {
    arguments: Record<string, unknown>;
    isError: boolean;
    resultCount: number;
  };
  assert.equal(row.userId, mcpContext.userId);
  assert.equal(row.tokenId, mcpContext.tokenId);
  assert.equal(row.latencyMs, 12);
  assert.equal(String(payload.arguments.summary).length, 2000);
  assert.equal((payload.arguments.tags as string[]).length, 20);
  assert.deepEqual(Object.keys(payload.arguments).sort(), ['environment', 'summary', 'tags']);
  assert(!JSON.stringify(row).includes(secret));
  assert(!JSON.stringify(row).includes('sensitive-token'));
  assert(!JSON.stringify(row).includes('eyJ'));
  assert(!JSON.stringify(row).includes('AIza'));
  fail = true;
  await assert.doesNotReject(
    service.recordInvocation(
      mcpContext,
      'search_memory',
      { query: 42, environment: 'pessoal' },
      { isError: false, resultCount: 2 },
      0,
    ),
  );
  assert.deepEqual((inserted[1].payload as typeof payload).arguments, { environment: 'pessoal' });
});

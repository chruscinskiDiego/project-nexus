import { sql } from 'drizzle-orm';
import type { DrizzleDb } from '../../src/database/database.provider';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { McpAuditService } from '../../src/mcp/mcp-audit.service';
import { createMcpFixture, rpcBody } from '../support/mcp-app';
import { issueMcpToken } from '../../src/mcp-tokens/mcp-token-issuance';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
test(
  'audit persists once for every known invocation, survives INSERT failure and never logs protocol discovery',
  { timeout: 90000 },
  async () => {
    const f = await createMcpFixture({
      searchMemory: async () => {
        await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT 1`);
          throw new Error('synthetic domain rollback');
        });

        return { count: 0, matches: [] };
      },
    });
    const db: DrizzleDb = f.orm;
    try {
      await f.call('tools/list');
      await f.call('unknown/method');
      await f.call('tools/call', { name: 'unknown', arguments: {} });
      assert.equal(
        (await f.db.pool.query('SELECT count(*)::int AS n FROM mcp_audit_logs')).rows[0].n,
        0,
      );
      await f.call('tools/call', { name: 'list_projects', arguments: {} });
      await f.call('tools/call', {
        name: 'search_memory',
        arguments: { query: 42, secret: 'Bearer never-store' },
      });
      await f.call('tools/call', {
        name: 'search_memory',
        arguments: { query: 'valid', environment: 'other' },
      });
      const readOnly = await issueMcpToken(f.orm, f.owner, {
        name: 'Only read',
        allowedEnvironments: ['pessoal'],
        permissions: ['read'],
      });
      await f.post(
        rpcBody('tools/call', {
          name: 'log_work',
          arguments: { summary: 'valid summary', environment: 'pessoal' },
        }),
        readOnly.plainTextToken,
      );
      const { rows } = await f.db.pool.query('SELECT * FROM mcp_audit_logs ORDER BY created_at');
      assert.equal(rows.length, 4);
      assert(rows.every((r) => r.user_id === f.owner && r.latency_ms >= 0));
      assert.equal(rows[0].token_id, f.tokenId);
      assert.equal(rows[0].payload.isError, false);
      assert(rows.slice(1).every((r) => r.payload.isError && r.payload.resultCount === 0));
      assert(!JSON.stringify(rows).includes('never-store'));
      assert(!JSON.stringify(rows).includes('Authorization'));
      const auditor = new McpAuditService(f.orm);
      const rolledBack = await f.call('tools/call', {
        name: 'search_memory',
        arguments: { query: 'trigger domain rollback' },
      });
      assert.equal((await rolledBack.json()).result.isError, true);
      assert.equal(
        (await f.db.pool.query('SELECT count(*)::int AS n FROM mcp_audit_logs')).rows[0].n,
        5,
      );
      await auditor.recordInvocation(
        {
          userId: f.owner,
          tokenId: readOnly.id,
          allowedEnvironments: ['pessoal'],
          permissions: ['read'],
        },
        'list_projects',
        {},
        { isError: true, resultCount: 0 },
        0,
      );
      assert.equal(
        (await f.db.pool.query('SELECT count(*)::int AS n FROM mcp_audit_logs')).rows[0].n,
        6,
      );
      await f.db.pool.query('ALTER TABLE mcp_audit_logs RENAME TO unavailable_audit');
      try {
        const success = await f.call('tools/call', { name: 'list_projects', arguments: {} });
        assert.equal((await success.json()).result.isError, false);
        const error = await f.call('tools/call', {
          name: 'search_memory',
          arguments: { query: 42 },
        });
        assert.equal((await error.json()).result.isError, true);
      } finally {
        await f.db.pool.query('ALTER TABLE unavailable_audit RENAME TO mcp_audit_logs');
      }

      await f.db.pool.query('DELETE FROM mcp_tokens WHERE id=$1', [readOnly.id]);
      await assert.doesNotReject(
        auditor.recordInvocation(
          {
            userId: f.owner,
            tokenId: readOnly.id,
            allowedEnvironments: ['pessoal'],
            permissions: ['read'],
          },
          'list_projects',
          {},
          { isError: false, resultCount: 0 },
          0,
        ),
      );
      assert.equal(
        (await f.db.pool.query('SELECT count(*)::int AS n FROM mcp_audit_logs')).rows[0].n,
        6,
      );
      const client = new Client({ name: 'final-sdk-client', version: '1' });
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL(f.url + '/mcp'), {
            requestInit: { headers: { Authorization: `Bearer ${f.token}` } },
          }),
        );
        assert.equal((await client.listTools()).tools.length, 3);
      } finally {
        await client.close();
      }
    } finally {
      mock.restoreAll();
      await f.close();
    }
  },
);

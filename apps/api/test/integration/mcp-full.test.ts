import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import type { S3Client } from '@aws-sdk/client-s3';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { createAuthApp } from '../support/auth-app';
import { createMcpFixture } from '../support/mcp-app';
import { VersionedS3 } from '../support/mcp-fixtures';
import { FakeGenkit } from '../support/ingestion-fixtures';
import { MCP_TOOL_EXECUTOR } from '../../src/mcp/mcp-runtime.contracts';
import { McpToolsService } from '../../src/mcp/mcp-tools.service';
import { MCP_DAILY_LOCK_POOL } from '../../src/mcp/mcp-daily-lock.service';
import type { Pool } from 'pg';
test(
  'production AppModule binds all three real tools and persisted audit with isolated external substitutes',
  { timeout: 90000 },
  async () => {
    const f = await createMcpFixture();
    const s3 = new VersionedS3();
    const full = await createAuthApp(f.db.url, s3 as unknown as S3Client, new FakeGenkit());
    full.app.get(ConfigService).set('GOOGLE_CALLBACK_URL', full.url + '/auth/google/callback');
    const client = new Client({ name: 'full-module-sdk', version: '1' });
    const other = new Client({ name: 'independent-client', version: '1' });
    const lockPool = full.app.get<Pool>(MCP_DAILY_LOCK_POOL);
    try {
      assert.equal(full.app.get(MCP_TOOL_EXECUTOR), full.app.get(McpToolsService));
      await client.connect(
        new StreamableHTTPClientTransport(new URL(full.url + '/mcp'), {
          requestInit: { headers: { Authorization: `Bearer ${f.token}` } },
        }),
      );
      const written = CallToolResultSchema.parse(
        await client.callTool({
          name: 'log_work',
          arguments: {
            environment: 'pessoal',
            summary: 'Production module control',
            date: '2099-12-31',
          },
        }),
      );
      assert.equal(written.isError, false);
      assert(written.structuredContent?.indexedChunks);
      const found = CallToolResultSchema.parse(
        await client.callTool({
          name: 'search_memory',
          arguments: { environment: 'pessoal', query: 'Production module control' },
        }),
      );
      assert.equal(found.isError, false);
      assert(Number(found.structuredContent?.count) > 0);
      assert.equal(
        (await client.callTool({ name: 'list_projects', arguments: {} })).isError,
        false,
      );
      await other.connect(
        new StreamableHTTPClientTransport(new URL(full.url + '/mcp'), {
          requestInit: { headers: { Authorization: `Bearer ${f.otherToken}` } },
        }),
      );
      const isolated = CallToolResultSchema.parse(
        await other.callTool({
          name: 'search_memory',
          arguments: { query: 'Production module control' },
        }),
      );
      assert.equal(isolated.structuredContent?.count, 0);
      const rows = (await f.db.pool.query('SELECT tool_name, user_id, payload FROM mcp_audit_logs'))
        .rows;
      assert.equal(rows.length, 4);
      assert.equal(rows.filter((row) => row.user_id === f.owner).length, 3);
      assert.equal(lockPool.totalCount, 1);
    } finally {
      await client.close();
      await other.close();
      await full.app.close();
      await f.close();
    }

    assert.equal(full.pool.totalCount, 0);
    assert.equal(lockPool.totalCount, 0);
  },
);

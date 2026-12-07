import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { S3Client } from '@aws-sdk/client-s3';
import { drizzle } from 'drizzle-orm/node-postgres';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { McpAuditService } from '../../src/mcp/mcp-audit.service';
import type { McpToolExecutor, McpAuditWriter } from '../../src/mcp/mcp-runtime.contracts';
import { issueMcpToken } from '../../src/mcp-tokens/mcp-token-issuance';
import { createAuthApp } from './auth-app';
import { createTestDatabase } from './test-database';
import { insertUser } from './fixtures';
import { emptyExecutor } from './mcp-client';
import { VersionedS3 } from './mcp-fixtures';
import { FakeGenkit } from './ingestion-fixtures';
import * as schema from '../../src/database/schema';
loadRootEnv();
export const rpcBody = (method: string, params: Record<string, unknown> = {}) => ({
  jsonrpc: '2.0',
  id: 1,
  method,
  params,
});
export async function createMcpApp(
  databaseUrl: string,
  executor: McpToolExecutor = emptyExecutor,
  auditor?: McpAuditWriter,
) {
  const ctx = await createAuthApp(
    databaseUrl,
    new VersionedS3() as unknown as S3Client,
    new FakeGenkit(),
    { executor, auditor },
  );
  ctx.app.get(ConfigService).set('GOOGLE_CALLBACK_URL', ctx.url + '/auth/google/callback');

  return ctx;
}

export async function createMcpFixture(overrides: Partial<McpToolExecutor> = {}) {
  const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
  try {
    await db.migrate();
    const owner = await insertUser(db.pool);
    const other = await insertUser(db.pool);
    const inactiveUser = await insertUser(db.pool);
    const orm = drizzle(db.pool, { schema });
    const make = (user: string, name: string, extra: Record<string, unknown> = {}) =>
      issueMcpToken(orm, user, {
        name,
        allowedEnvironments: ['pessoal', 'profissional'],
        ...extra,
      });
    const token = await make(owner, 'MCP owner');
    const otherToken = await make(other, 'MCP other', { allowedEnvironments: ['other'] });
    const expired = await make(owner, 'Expired MCP', { expiresAt: '2000-01-01T00:00:00Z' });
    const revoked = await make(owner, 'Revoked MCP');
    const inactive = await make(inactiveUser, 'Inactive MCP');
    await db.pool.query('UPDATE mcp_tokens SET is_active=false WHERE id=$1', [revoked.id]);
    await db.pool.query('UPDATE users SET is_active=false WHERE id=$1', [inactiveUser]);
    const auditCalls: Parameters<McpAuditWriter['recordInvocation']>[] = [];
    const appCtx = await createMcpApp(
      db.url,
      { ...emptyExecutor, ...overrides },
      {
        recordInvocation: async (...args) => {
          auditCalls.push(args);
          await new McpAuditService(orm).recordInvocation(...args);
        },
      },
    );
    const post = (
      body: unknown,
      credential: string | null = token.plainTextToken,
      extraHeaders: HeadersInit = {},
    ) => {
      const headers = new Headers({
        Host: new URL(appCtx.url).host,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      });
      if (credential) headers.set('Authorization', `Bearer ${credential}`);
      new Headers(extraHeaders).forEach((value, name) => headers.set(name, value));

      return fetch(appCtx.url + '/mcp', {
        method: 'POST',
        headers,
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });
    };

    return {
      ...appCtx,
      db,
      owner,
      other,
      orm,
      auditCalls,
      token: token.plainTextToken,
      tokenId: token.id,
      otherToken: otherToken.plainTextToken,
      expired: expired.plainTextToken,
      revoked: revoked.plainTextToken,
      inactive: inactive.plainTextToken,
      webJwt: await appCtx.app
        .get(JwtService)
        .signAsync({ sub: owner, email: 'owner@example.test' }),
      post,
      call: (method: string, params: Record<string, unknown> = {}) => post(rpcBody(method, params)),
      request: (method: string, credential: string | null = token.plainTextToken) =>
        fetch(appCtx.url + '/mcp', {
          method,
          headers: {
            Host: new URL(appCtx.url).host,
            ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
          },
        }),
      close: async () => {
        try {
          await appCtx.app.close();
        } finally {
          await db.close();
        }
      },
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function withMcpApp(
  action: (fixture: Awaited<ReturnType<typeof createMcpFixture>>) => Promise<void>,
): Promise<void> {
  const f = await createMcpFixture();
  try {
    await action(f);
  } finally {
    await f.close();
  }
}

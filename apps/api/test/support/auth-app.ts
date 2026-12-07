import { ConfigService } from '@nestjs/config';
import { parseEnvironment } from '@nexus/shared';
import { authEnv } from './auth-fixtures';
import {
  MCP_TOOL_EXECUTOR,
  MCP_AUDIT_WRITER,
  type McpToolExecutor,
  type McpAuditWriter,
} from '../../src/mcp/mcp-runtime.contracts';
import { MCP_DAILY_LOCK_POOL, createDailyLockPool } from '../../src/mcp/mcp-daily-lock.service';
import { GENKIT_AI, GENKIT_EMBEDDER } from '../../src/ai/genkit.provider';
import { FakeGenkit } from './ingestion-fixtures';
import type { S3Client } from '@aws-sdk/client-s3';
import { R2_CLIENT } from '../../src/storage/storage-client.provider';
import './install-auth-env';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../../src/app.module';
import { PG_POOL, createDatabasePool } from '../../src/database/database.provider';
import { configureHttp } from '../../src/configure-http';
export async function createAuthApp(
  databaseUrl: string,
  storageClient?: S3Client,
  ai = new FakeGenkit(),
  mcp: { executor?: McpToolExecutor; auditor?: McpAuditWriter } = {},
) {
  const pool = createDatabasePool(databaseUrl);
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(parseEnvironment({ ...authEnv, DATABASE_URL: databaseUrl })))
    .overrideProvider(PG_POOL)
    .useValue(pool)
    .overrideProvider(MCP_DAILY_LOCK_POOL)
    .useValue(createDailyLockPool(databaseUrl))
    .overrideProvider(GENKIT_AI)
    .useValue(ai)
    .overrideProvider(GENKIT_EMBEDDER)
    .useValue('fake-embedder');
  if (storageClient) builder.overrideProvider(R2_CLIENT).useValue(storageClient);
  if (mcp.executor) builder.overrideProvider(MCP_TOOL_EXECUTOR).useValue(mcp.executor);
  if (mcp.auditor) builder.overrideProvider(MCP_AUDIT_WRITER).useValue(mcp.auditor);
  const module = await builder.compile();
  const app = module.createNestApplication({ logger: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  return {
    app,
    ai,
    pool,
    url,
    jwt: app.get(JwtService),
    request: (path: string, token?: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);

      return fetch(url + path, { ...init, headers, redirect: 'manual' });
    },
  };
}

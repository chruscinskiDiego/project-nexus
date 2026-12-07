import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { DrizzleDb } from '../database/database.provider';
import type { EmbeddingService } from '../ai/embedding.service';
import { McpToolError } from './mcp-tool.error';
import { McpToolsService } from './mcp-tools.service';
import { mcpContext, scope } from '../../test/support/mcp-fixtures';
export const mcpConfig = () =>
  new ConfigService({
    MCP_DEFAULT_SEARCH_LIMIT: 10,
    MCP_MAX_SEARCH_LIMIT: 20,
    MCP_DEFAULT_SIMILARITY_THRESHOLD: 0.65,
    MCP_DEFAULT_TIMEZONE: 'America/Sao_Paulo',
  });
test('search authorizes before dependencies, embeds outside tx and sets LOCAL before bound SELECT', async () => {
  const events: string[] = [];
  const queries: { sql: string; params: unknown[] }[] = [];
  const db = {
    transaction: async (fn: (tx: unknown) => unknown) => {
      events.push('tx');

      return fn({
        execute: async (query: SQL) => {
          const compiled = new PgDialect().sqlToQuery(query);
          queries.push(compiled);
          events.push(compiled.sql.startsWith('SET LOCAL') ? 'set' : 'select');

          return { rows: [] };
        },
      });
    },
  };
  const embeddings = {
    embedQuery: async () => {
      events.push('embedding');

      return [1, ...Array<number>(767).fill(0)];
    },
  };
  const service = new McpToolsService(
    db as unknown as DrizzleDb,
    embeddings as unknown as EmbeddingService,
    mcpConfig(),
    {} as R2StorageService,
    new NoteParserService(),
    {} as IngestionService,
    {} as McpDailyLockService,
  );
  await assert.rejects(service.searchMemory(scope(['write']), { query: 'ok' }));
  await assert.rejects(service.searchMemory(mcpContext, { query: 'ok', environment: 'other' }));
  await assert.rejects(service.searchMemory(mcpContext, { query: 'ok', limit: 21 }));
  assert.deepEqual(events, []);
  assert.deepEqual(
    await service.searchMemory(mcpContext, { query: 'question', project: "O'Reilly" }),
    { count: 0, matches: [] },
  );
  assert.deepEqual(events, ['embedding', 'tx', 'set', 'select']);
  assert(queries[1].params.includes("O'Reilly"));
  assert(!queries[1].sql.includes("O'Reilly"));
  assert(queries[1].sql.includes("d.status = 'indexed'"));
  assert(queries[1].params.includes(0.65));
  assert(queries[1].params.includes(10));
  embeddings.embedQuery = async () => {
    throw new Error('sensitive upstream');
  };

  await assert.rejects(service.searchMemory(mcpContext, { query: 'ok' }), /Search unavailable/);
});

import type { S3Client } from '@aws-sdk/client-s3';
import { R2StorageService } from '../storage/r2-storage.service';
import { NoteParserService } from '../storage/note-parser.service';
import type { IngestionService } from '../ingestion/ingestion.service';
import type { McpDailyLockService } from './mcp-daily-lock.service';
import { VersionedS3 } from '../../test/support/mcp-fixtures';
import { storageEnv, s3Error } from '../../test/support/storage-fixtures';
import { parseStorageEnvironment, type IngestionResult } from '@nexus/shared';
function diaryUnit() {
  const s3 = new VersionedS3();
  const storage = new R2StorageService(
    s3 as unknown as S3Client,
    new ConfigService(parseStorageEnvironment(storageEnv)),
    async () => 'unused',
  );
  let action: IngestionResult['action'] = 'indexed';
  const ingestions: unknown[][] = [];
  const ingestion = {
    ingestFile: async (...args: unknown[]) => {
      ingestions.push(args);

      return { action, totalChunks: 7 };
    },
  };
  const locks = {
    withDailyLock: async (
      _u: string,
      _k: string,
      operation: (held: () => void) => Promise<unknown>,
    ) => operation(() => {}),
  };
  const service = new McpToolsService(
    {} as DrizzleDb,
    {} as EmbeddingService,
    mcpConfig(),
    storage,
    new NoteParserService(),
    ingestion as unknown as IngestionService,
    locks as unknown as McpDailyLockService,
  );

  return {
    s3,
    service,
    ingestions,
    setAction: (value: IngestionResult['action']) => {
      action = value;
    },
  };
}

test('log_work preserves metadata/body, merges tags, indexes once without force and distinguishes partial persistence', async () => {
  const f = diaryUnit();
  const input = {
    summary: 'First entry',
    environment: 'pessoal',
    project: 'nexus',
    date: '2026-12-06',
    tags: ['one', 'one'],
  };
  await assert.rejects(f.service.logWork(scope(['read']), input));
  await assert.rejects(f.service.logWork(mcpContext, { ...input, date: '2026-02-30' }));
  assert.equal(f.s3.calls.length, 0);
  const first = await f.service.logWork(scope(['write']), input);
  assert.equal(first.indexedChunks, 7);
  assert(first.createdNewFile);
  assert.equal(f.ingestions[0].length, 2);
  const object = f.s3.objects.get(first.r2Key)!;
  assert(object.content.includes('First entry'));
  assert(!object.content.includes('project:'));
  object.content = object.content.replace(
    'type: daily-log',
    'project: existing-project\nextra:\n  nested: true\ntype: daily-log',
  );
  const second = await f.service.logWork(mcpContext, {
    ...input,
    summary: 'Second entry',
    tags: ['one', 'two'],
  });
  assert(!second.createdNewFile);
  const parsed = new NoteParserService().parseMarkdownNoteForUpdate(
    first.r2Key,
    f.s3.objects.get(first.r2Key)!.content,
  );
  assert.equal(parsed.frontmatter.project, 'existing-project');
  assert.deepEqual(parsed.frontmatter.extra, { nested: true });
  assert.deepEqual(parsed.frontmatter.tags, ['one', 'two']);
  assert(parsed.parsed.body.includes('First entry'));
  assert(parsed.parsed.body.includes('Second entry'));
  f.setAction('skipped');
  assert.equal((await f.service.logWork(mcpContext, input)).indexedChunks, 7);
  for (const action of ['failed', 'ignored'] as const) {
    f.setAction(action);
    await assert.rejects(
      f.service.logWork(mcpContext, input),
      (e: unknown) =>
        e instanceof McpToolError &&
        e.payload.error.code === 'INDEXING_FAILED' &&
        e.payload.error.saved === true &&
        e.payload.error.indexed === false,
    );
  }

  object.content = '---\nenvironment: other\n---\n# Wrong environment';
  const puts = f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length;
  f.s3.objects.set(first.r2Key, object);
  await assert.rejects(f.service.logWork(mcpContext, input));
  assert.equal(f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length, puts);
});
test('log_work only rebases definitive single-attempt CAS conflicts and never repeats ambiguous writes', async () => {
  const input = { summary: 'Controlled entry', environment: 'pessoal', date: '2026-12-06' };
  const f = diaryUnit();
  f.s3.putFault = Object.assign(s3Error('PreconditionFailed', 412), {
    $metadata: { httpStatusCode: 412, attempts: 1 },
  });
  await assert.rejects(
    f.service.logWork(mcpContext, input),
    (e: unknown) =>
      e instanceof McpToolError &&
      e.payload.error.code === 'DAILY_LOG_CONFLICT' &&
      e.payload.error.saved === false,
  );
  assert.equal(f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length, 3);
  f.s3.calls = [];
  f.s3.putFault = Object.assign(s3Error('PreconditionFailed', 412), {
    $metadata: { httpStatusCode: 412, attempts: 2 },
  });
  await assert.rejects(
    f.service.logWork(mcpContext, input),
    (e: unknown) =>
      e instanceof McpToolError &&
      e.payload.error.code === 'WRITE_OUTCOME_UNKNOWN' &&
      e.payload.error.saved === null,
  );
  assert.equal(f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length, 1);
  assert.equal(f.ingestions.length, 0);
  f.s3.putFault = undefined;
  f.s3.readFault = s3Error('AccessDenied', 403);
  f.s3.calls = [];
  await assert.rejects(f.service.logWork(mcpContext, input));
  assert(!f.s3.calls.some((c) => c.constructor.name === 'PutObjectCommand'));
});

test('list projects requires read and retains full token environments even for filtered empty groups', async () => {
  const queries: SQL[] = [];
  const service = new McpToolsService(
    {
      execute: async (query: SQL) => {
        queries.push(query);

        return { rows: [] };
      },
    } as unknown as DrizzleDb,
    {} as EmbeddingService,
    mcpConfig(),
    {} as R2StorageService,
    new NoteParserService(),
    {} as IngestionService,
    {} as McpDailyLockService,
  );
  await assert.rejects(service.listProjects(scope(['write']), {}));
  await assert.rejects(service.listProjects(mcpContext, { environment: 'other' }));
  assert.equal(queries.length, 0);
  assert.deepEqual(await service.listProjects(mcpContext, { environment: ' PESSOAL ' }), {
    allowedEnvironments: ['pessoal', 'profissional'],
    projects: [],
  });
  const query = new PgDialect().sqlToQuery(queries[0]);
  assert(query.sql.includes('COUNT(*)::int'));
  assert(!query.sql.includes('document_chunks'));
});

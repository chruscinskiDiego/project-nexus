import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import type { Genkit } from 'genkit';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { R2StorageService } from '../../src/storage/r2-storage.service';
import { NoteParserService } from '../../src/storage/note-parser.service';
import type { IngestionService } from '../../src/ingestion/ingestion.service';
import type { McpDailyLockService } from '../../src/mcp/mcp-daily-lock.service';
import { McpToolsService } from '../../src/mcp/mcp-tools.service';
import type { ConfiguredEmbedder } from '../../src/ai/genkit.provider';
import { EmbeddingService } from '../../src/ai/embedding.service';
import { createMcpFixture } from '../support/mcp-app';
import { FakeGenkit } from '../support/ingestion-fixtures';
import { cosineVector } from '../support/mcp-fixtures';
import { syntheticHash } from '../support/fixtures';
import * as schema from '../../src/database/schema';
test(
  'search SQL applies owner/status/scope/filters/cutoff before ordered top-k and leaves no LOCAL state',
  { timeout: 90000 },
  async () => {
    const f = await createMcpFixture({
      searchMemory: (ctx, input) => tools.searchMemory(ctx, input),
    });
    const ai = new FakeGenkit();
    const config = new ConfigService({
      MCP_DEFAULT_SEARCH_LIMIT: 10,
      MCP_MAX_SEARCH_LIMIT: 20,
      MCP_DEFAULT_SIMILARITY_THRESHOLD: 0.65,
    });
    const tools: McpToolsService = new McpToolsService(
      drizzle(f.db.pool, { schema }),
      new EmbeddingService(ai as unknown as Genkit, {} as ConfiguredEmbedder, config),
      config,
      {} as R2StorageService,
      new NoteParserService(),
      {} as IngestionService,
      {} as McpDailyLockService,
    );
    const ctx = {
      userId: f.owner,
      tokenId: f.tokenId,
      allowedEnvironments: ['pessoal', 'profissional'],
      permissions: ['read' as const],
    };
    const seed = async (
      owner: string,
      env: string,
      status: string,
      similarity: number,
      project: string | null = 'nexus',
      docType = 'note',
    ) => {
      const {
        rows: [doc],
      } = await f.db.pool.query(
        'INSERT INTO documents(user_id,r2_key,title,content_hash,environment,project,status,doc_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        [
          owner,
          owner + '/' + syntheticHash() + '.md',
          'Memory ' + similarity,
          syntheticHash(),
          env,
          project,
          status,
          docType,
        ],
      );
      await f.db.pool.query(
        'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,0,$2,$3,$4::vector)',
        [
          doc.id,
          'Memory control ' + similarity,
          syntheticHash(),
          JSON.stringify(cosineVector(similarity)),
        ],
      );

      return doc.id;
    };

    try {
      for (let i = 0; i < 25; i++) await seed(f.owner, 'pessoal', 'indexed', 0.99 - i / 100);
      await seed(f.owner, 'other', 'indexed', 1);
      await seed(f.other, 'pessoal', 'indexed', 1);
      await seed(f.owner, 'pessoal', 'pending', 1);
      await seed(f.owner, 'pessoal', 'failed', 1);
      await seed(f.owner, 'profissional', 'indexed', 0.64996);
      await seed(f.owner, 'profissional', 'indexed', 0.65004);
      await seed(f.owner, 'profissional', 'indexed', 0.9, "O'Reilly", 'architecture');
      const before = (await f.db.pool.query('SHOW hnsw.iterative_scan')).rows;
      const first = await tools.searchMemory(ctx, { query: 'memory' });
      assert.equal(first.count, 10);
      assert(first.matches.every((m) => m.environment === 'pessoal' && m.similarity >= 0.65));
      assert(
        first.matches.every((m, i) => i === 0 || m.similarity <= first.matches[i - 1].similarity),
      );
      assert.equal(
        (await tools.searchMemory(ctx, { query: 'memory', limit: 20, environment: 'pessoal' }))
          .count,
        20,
      );
      const filtered = await tools.searchMemory(ctx, {
        query: 'memory',
        environment: ' PROFISSIONAL ',
        project: "O'Reilly",
        docType: 'architecture',
      });
      assert.equal(filtered.count, 1);
      assert.equal(filtered.matches[0].project, "O'Reilly");
      assert.equal(
        (
          await tools.searchMemory(ctx, {
            query: 'memory',
            environment: 'profissional',
            project: 'nexus',
          })
        ).count,
        1,
      );
      assert.equal((await tools.searchMemory(ctx, { query: 'memory', minSimilarity: 1 })).count, 0);
      const http = await f.call('tools/call', {
        name: 'search_memory',
        arguments: { query: 'memory' },
      });
      assert.equal((await http.json()).result.structuredContent.count, 10);
      await f.db.pool.query('ALTER TABLE document_chunks RENAME TO unavailable_chunks');
      try {
        await assert.rejects(tools.searchMemory(ctx, { query: 'memory' }), /Search unavailable/);
      } finally {
        await f.db.pool.query('ALTER TABLE unavailable_chunks RENAME TO document_chunks');
      }

      assert.deepEqual((await f.db.pool.query('SHOW hnsw.iterative_scan')).rows, before);
      config.set('MCP_MAX_SEARCH_LIMIT', 3);
      config.set('MCP_DEFAULT_SEARCH_LIMIT', 3);
      const calls = ai.calls.length;
      await assert.rejects(tools.searchMemory(ctx, { query: 'memory', limit: 4 }));
      assert.equal(ai.calls.length, calls);
      assert.equal((await tools.searchMemory(ctx, { query: 'memory' })).count, 3);
      assert.deepEqual((await f.db.pool.query('SHOW hnsw.iterative_scan')).rows, before);
    } finally {
      await f.close();
    }
  },
);

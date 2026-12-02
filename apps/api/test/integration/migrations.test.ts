import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { loadRootEnv, repositoryRoot } from '@nexus/shared/node';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';

loadRootEnv();
const adminUrl = parseDatabaseEnvironment(process.env).DATABASE_URL;

test(
  'initial migration, catalogs, reapplication and existing vector extension',
  { timeout: 120000 },
  async () => {
    const db = await createTestDatabase(adminUrl);
    try {
      const sql = readFileSync(
        resolve(repositoryRoot, 'apps/api/drizzle/0000_foundation.sql'),
        'utf8',
      );
      assert(sql.indexOf('CREATE EXTENSION IF NOT EXISTS vector;') < sql.indexOf('CREATE TABLE'));
      assert.equal(
        (await db.pool.query("SELECT extversion FROM pg_extension WHERE extname='vector'"))
          .rowCount,
        0,
      );
      await db.migrate();
      const userId = await insertUser(db.pool);
      await db.migrate();
      assert.equal((await db.pool.query('SELECT id FROM users WHERE id=$1', [userId])).rowCount, 1);
      const tables = await db.pool.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      );
      assert.deepEqual(
        tables.rows.map((row) => row.tablename),
        ['document_chunks', 'document_links', 'documents', 'mcp_audit_logs', 'mcp_tokens', 'users'],
      );
      const indexes = await db.pool.query<{ indexname: string; indexdef: string }>(
        "SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public'",
      );
      const definitions = new Map(indexes.rows.map((row) => [row.indexname, row.indexdef]));
      assert.match(
        definitions.get('idx_chunks_embedding_hnsw') ?? '',
        /USING hnsw.*vector_cosine_ops/,
      );
      assert.match(definitions.get('idx_chunks_embedding_hnsw') ?? '', /m='?16'?/);
      assert.match(definitions.get('idx_chunks_embedding_hnsw') ?? '', /ef_construction='?64'?/);
      assert.match(definitions.get('idx_documents_metadata') ?? '', /USING gin/);
      for (const name of [
        'idx_documents_filters',
        'idx_documents_date',
        'idx_chunks_doc_hash',
        'uq_chunks_doc_index',
        'uq_links_source_target_type',
        'idx_links_source',
        'idx_links_target',
        'idx_mcp_tokens_user',
        'idx_audit_user_created',
      ])
        assert(definitions.has(name), name);
      assert(!indexes.rows.some((row) => /tsvector|pg_trgm/.test(row.indexdef)));
      const extensions = await db.pool.query<{ extname: string }>(
        'SELECT extname FROM pg_extension',
      );
      assert(!extensions.rows.some((row) => row.extname === 'pg_trgm'));
      // Compare the database to the independent design contract, including all 57 fields.
      const model = readFileSync(
        resolve(repositoryRoot, 'specs/001-fundacao-banco-dados/data-model.md'),
        'utf8',
      );
      for (const table of tables.rows.map((row) => row.tablename)) {
        const section = model.split(`## ${table}\n`)[1].split('\n## ')[0];
        const expected = section
          .split('\n')
          .filter(
            (line) =>
              line.startsWith('| ') && !line.startsWith('| Campo') && !line.startsWith('| ---'),
          )
          .map((line) =>
            line
              .split('|')
              .slice(1, -1)
              .map((cell) => cell.trim()),
          )
          .filter((cells) => cells.length === 4);
        const columns = await db.pool.query<{ name: string; type: string; nullable: boolean }>(
          `SELECT a.attname AS name, format_type(a.atttypid,a.atttypmod) AS type, NOT a.attnotnull AS nullable
         FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
         WHERE n.nspname='public' AND c.relname=$1 AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum`,
          [table],
        );
        assert.deepEqual(
          columns.rows,
          expected.map(([name, type, nullable]) => ({
            name,
            type: type === 'timestamptz' ? 'timestamp with time zone' : type,
            nullable: nullable === 'sim',
          })),
          table,
        );
      }

      const compatible = await db.pool.query<{ extversion: string }>(
        "SELECT extversion FROM pg_extension WHERE extname='vector'",
      );
      assert(compatible.rows[0].extversion);
      const client = await db.pool.connect();
      client.release(true);
      const { Pool } = await import('pg');
      const reconnected = new Pool({ connectionString: db.url });
      try {
        assert.equal(
          (await reconnected.query('SELECT id FROM users WHERE id=$1', [userId])).rowCount,
          1,
        );
      } finally {
        await reconnected.end();
      }
    } finally {
      await db.close();
    }

    const preinstalled = await createTestDatabase(adminUrl);
    try {
      await preinstalled.pool.query('CREATE EXTENSION vector');
      await preinstalled.migrate();
      assert.equal(
        (await preinstalled.pool.query('SELECT count(*) FROM users')).rows[0].count,
        '0',
      );
    } finally {
      await preinstalled.close();
    }
  },
);

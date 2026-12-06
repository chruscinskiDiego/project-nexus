import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Genkit } from 'genkit';
import type { R2StorageService } from '../../src/storage/r2-storage.service';
import { loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';
import { FakeGenkit, ingestionNote } from '../support/ingestion-fixtures';
import { IngestionService } from '../../src/ingestion/ingestion.service';
import { MarkdownChunkerService } from '../../src/ingestion/markdown-chunker.service';
import { EmbeddingService } from '../../src/ai/embedding.service';
import type { ConfiguredEmbedder } from '../../src/ai/genkit.provider';
import { NoteParserService } from '../../src/storage/note-parser.service';
import { validateUserId, normalizeRelativePath } from '../../src/storage/storage-key';
import * as schema from '../../src/database/schema';
loadRootEnv();
export async function ingestionDatabase() {
  const database = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
  await database.migrate();
  const userId = await insertUser(database.pool);
  const other = await insertUser(database.pool);
  const ai = new FakeGenkit();
  let raw = ingestionNote;
  const config = new ConfigService({ INGESTION_EMBEDDING_BATCH_SIZE: 50, R2_VAULT_ROOT: '' });
  const storage = {
    buildKey: (u: string, p: string) => {
      validateUserId(u);

      return u + '/' + normalizeRelativePath(p);
    },
    getObjectText: async () => ({ content: raw }),
    listObjects: async () => [],
  };
  const service = new IngestionService(
    drizzle(database.pool, { schema }),
    storage as unknown as R2StorageService,
    new NoteParserService(),
    new MarkdownChunkerService(),
    new EmbeddingService(ai as unknown as Genkit, {} as ConfiguredEmbedder, config),
    ai as unknown as Genkit,
    config,
  );

  return { database, userId, other, ai, service, setRaw: (text: string) => (raw = text) };
}

test(
  'publication preserves parsed metadata, finite unit vectors, id and empty document integrity',
  { timeout: 90000 },
  async () => {
    const f = await ingestionDatabase();
    try {
      const first = await f.service.ingestFile(f.userId, 'profissional/a.md');
      assert.equal(first.action, 'indexed');
      const { rows } = await f.database.pool.query(
        'SELECT d.*,count(c.id)::int AS chunks,max(abs(vector_norm(c.embedding)-1)) AS deviation,min(vector_dims(c.embedding)) AS dimensions FROM documents d LEFT JOIN document_chunks c ON c.document_id=d.id WHERE d.user_id=$1 GROUP BY d.id',
        [f.userId],
      );
      assert.equal(rows[0].title, 'Ingestion acceptance');
      assert.equal(rows[0].project, 'nexus');
      assert.equal(rows[0].doc_type, 'architecture');
      assert.equal(rows[0].chunks, 3);
      assert.equal(rows[0].dimensions, 768);
      assert(rows[0].deviation <= 1e-5);
      f.setRaw('---\nenvironment: profissional\n---\n');
      const empty = await f.service.ingestFile(f.userId, 'profissional/a.md');
      assert.equal(empty.documentId, first.documentId);
      assert.equal(empty.totalChunks, 0);
      assert.equal(
        (await f.database.pool.query('SELECT count(*)::int AS n FROM document_chunks')).rows[0].n,
        0,
      );
    } finally {
      await f.database.close();
    }
  },
);
test(
  'incremental database publication reuses scoped vectors, replaces row IDs and keeps contiguous order',
  { timeout: 90000 },
  async () => {
    const f = await ingestionDatabase();
    try {
      const initial = await f.service.ingestFile(f.userId, 'profissional/a.md');
      const before = (
        await f.database.pool.query(
          'SELECT id,chunk_hash,embedding::text FROM document_chunks WHERE document_id=$1 ORDER BY chunk_index',
          [initial.documentId],
        )
      ).rows;
      f.setRaw(ingestionNote.replace('Beta paragraph.', 'Edited beta'));
      const changed = await f.service.ingestFile(f.userId, 'profissional/a.md');
      assert.equal(changed.reusedChunks, 2);
      assert.equal(changed.embeddedChunks, 1);
      const after = (
        await f.database.pool.query(
          'SELECT id,chunk_hash,chunk_index,embedding::text FROM document_chunks WHERE document_id=$1 ORDER BY chunk_index',
          [initial.documentId],
        )
      ).rows;
      assert.equal(after[0].embedding, before[0].embedding);
      assert.equal(after[2].embedding, before[2].embedding);
      assert.notEqual(after[0].id, before[0].id);
      assert.deepEqual(
        after.map((r) => r.chunk_index),
        [0, 1, 2],
      );
      const other = await f.service.ingestFile(f.other, 'profissional/a.md');
      assert.equal(other.reusedChunks, 0);
      assert.equal(other.embeddedChunks, 3);
      assert.notEqual(other.documentId, initial.documentId);
    } finally {
      await f.database.close();
    }
  },
);
test(
  'new parse/read-date failures create diagnostic records; recovery retries even with same hash',
  { timeout: 90000 },
  async () => {
    const f = await ingestionDatabase();
    try {
      f.setRaw('---\nenvironment: [invalid\n---\nbody');
      const bad = await f.service.ingestFile(f.userId, 'profissional/bad.md');
      assert.equal(bad.action, 'failed');
      assert(bad.documentId);
      assert.equal(bad.totalChunks, 0);
      const record = (
        await f.database.pool.query('SELECT status,content_hash FROM documents WHERE id=$1', [
          bad.documentId,
        ])
      ).rows[0];
      assert.equal(record.status, 'failed');
      assert.match(record.content_hash, /^[a-f0-9]{64}$/);
      f.setRaw(
        ingestionNote.replace('type: architecture', 'type: architecture\ndate: "2026-99-99"'),
      );
      const date = await f.service.ingestFile(f.userId, 'profissional/date.md');
      assert.equal(date.action, 'failed');
      assert.equal(
        (
          await f.database.pool.query('SELECT doc_date FROM documents WHERE id=$1', [
            date.documentId,
          ])
        ).rows[0].doc_date,
        null,
      );
      f.setRaw(ingestionNote);
      const fixed = await f.service.ingestFile(f.userId, 'profissional/bad.md');
      assert.equal(fixed.action, 'indexed');
      assert.equal(fixed.documentId, bad.documentId);
    } finally {
      await f.database.close();
    }
  },
);
test(
  'database error after chunk deletion rolls back document and old chunks before diagnosis',
  { timeout: 90000 },
  async () => {
    const f = await ingestionDatabase();
    try {
      const first = await f.service.ingestFile(f.userId, 'profissional/a.md');
      const before = (
        await f.database.pool.query(
          'SELECT id,content,chunk_hash FROM document_chunks WHERE document_id=$1 ORDER BY chunk_index',
          [first.documentId],
        )
      ).rows;
      const hash = (
        await f.database.pool.query('SELECT content_hash FROM documents WHERE id=$1', [
          first.documentId,
        ])
      ).rows[0].content_hash;
      await f.database.pool.query(
        "CREATE FUNCTION reject_test_chunk() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.content LIKE '%SIMULATED_SQL_FAILURE%' THEN RAISE EXCEPTION 'deliberate SQL failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_test_chunk BEFORE INSERT ON document_chunks FOR EACH ROW EXECUTE FUNCTION reject_test_chunk()",
      );
      f.setRaw(ingestionNote.replace('Beta paragraph.', 'SIMULATED_SQL_FAILURE'));
      const failed = await f.service.ingestFile(f.userId, 'profissional/a.md');
      assert.equal(failed.action, 'failed');
      const after = (
        await f.database.pool.query(
          'SELECT id,content,chunk_hash FROM document_chunks WHERE document_id=$1 ORDER BY chunk_index',
          [first.documentId],
        )
      ).rows;
      assert.deepEqual(after, before);
      const d = (
        await f.database.pool.query(
          'SELECT status,content_hash,error_message FROM documents WHERE id=$1',
          [first.documentId],
        )
      ).rows[0];
      assert.equal(d.status, 'failed');
      assert.equal(d.content_hash, hash);
      assert(d.error_message);
      await f.database.pool.query(
        'DROP TRIGGER reject_test_chunk ON document_chunks;DROP FUNCTION reject_test_chunk()',
      );
      f.setRaw(ingestionNote);
      assert.equal((await f.service.ingestFile(f.userId, 'profissional/a.md')).action, 'indexed');
    } finally {
      await f.database.close();
    }
  },
);
test(
  'overlapping first publications and updates yield one complete version; owner conflicts never mutate foreign document',
  { timeout: 90000 },
  async () => {
    const f = await ingestionDatabase();
    try {
      for (const key of ['profissional/first.md', 'profissional/first.md']) {
        const results = await Promise.all([
          f.service.ingestFile(f.userId, key, true),
          f.service.ingestFile(f.userId, key, true),
        ]);
        assert(results.every((r) => r.action === 'indexed'));
        assert.equal(new Set(results.map((r) => r.documentId)).size, 1);
        assert.equal(
          (
            await f.database.pool.query(
              'SELECT count(*)::int AS n FROM document_chunks WHERE document_id=$1',
              [results[0].documentId],
            )
          ).rows[0].n,
          3,
        );
      }

      const key = f.userId + '/profissional/conflict.md';
      await f.database.pool.query(
        "INSERT INTO documents(user_id,r2_key,title,content_hash,environment) VALUES($1,$2,'Foreign','old','test')",
        [f.other, key],
      );
      await assert.rejects(() => f.service.ingestFile(f.userId, 'profissional/conflict.md'), {
        status: 503,
      });
      assert.equal(
        (await f.database.pool.query('SELECT title,status FROM documents WHERE r2_key=$1', [key]))
          .rows[0].title,
        'Foreign',
      );
    } finally {
      await f.database.close();
    }
  },
);
test(
  'list counts zero and failed chunks; delete cascades only own document and is repeatable',
  { timeout: 90000 },
  async () => {
    const f = await ingestionDatabase();
    try {
      await f.service.ingestFile(f.userId, 'profissional/a.md');
      await f.service.ingestFile(f.other, 'profissional/a.md');
      f.setRaw('');
      await f.service.ingestFile(f.userId, 'profissional/empty.md');
      await f.database.pool.query(
        "UPDATE documents SET status='pending' WHERE user_id=$1 AND r2_key=$2",
        [f.userId, f.userId + '/profissional/empty.md'],
      );
      const own = await f.service.listDocumentsForUser(f.userId);
      assert(own.some((d) => d.status === 'pending' && d.chunkCount === 0));
      assert(Date.parse(own[0].updatedAt) >= Date.parse(own[1].updatedAt));
      assert.equal(own.length, 2);
      assert(own.some((d) => d.chunkCount === 0));
      assert(own.some((d) => d.chunkCount === 3));
      assert(own.every((d) => d.r2Key.startsWith(f.userId + '/')));
      assert.deepEqual(await f.service.deleteDocumentByKey(f.userId, 'profissional/a.md'), {
        deleted: true,
      });
      assert.deepEqual(await f.service.deleteDocumentByKey(f.userId, 'profissional/a.md'), {
        deleted: false,
      });
      assert.equal((await f.service.listDocumentsForUser(f.other))[0].chunkCount, 3);
      assert.equal(
        (await f.database.pool.query('SELECT count(*)::int AS n FROM document_chunks')).rows[0].n,
        3,
      );
    } finally {
      await f.database.close();
    }
  },
);

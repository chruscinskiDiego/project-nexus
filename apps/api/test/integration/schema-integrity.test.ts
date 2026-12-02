import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { createTestDatabase } from '../support/test-database';
import { insertUser, insertDocument, syntheticHash, syntheticVector } from '../support/fixtures';

loadRootEnv();
const url = parseDatabaseEnvironment(process.env).DATABASE_URL;

test(
  'real constraints, defaults, nullable fields, directional links and deletion semantics',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(url);
    try {
      await db.migrate();
      const user = await insertUser(db.pool);
      const a = await insertDocument(db.pool, user);
      const b = await insertDocument(db.pool, user);
      const c = await insertDocument(db.pool, user);
      const rejected = async (sql: string, params: unknown[], code: string) => {
        await assert.rejects(
          db.pool.query(sql, params),
          (error: unknown) => error instanceof Error && 'code' in error && error.code === code,
        );
      };

      // Each rejected statement is its own transaction, so subsequent checks stay usable.
      const originalUser = (await db.pool.query('SELECT * FROM users WHERE id=$1', [user])).rows[0];
      await rejected(
        'INSERT INTO users(google_id,email) VALUES($1,$2)',
        [originalUser.google_id, 'another@example.test'],
        '23505',
      );
      await rejected(
        'INSERT INTO users(google_id,email) VALUES($1,$2)',
        [randomUUID(), originalUser.email],
        '23505',
      );
      const doc = (await db.pool.query('SELECT * FROM documents WHERE id=$1', [a])).rows[0];
      assert.equal(doc.status, 'indexed');
      assert.equal(doc.doc_type, 'note');
      assert.equal(doc.mime_type, 'text/markdown');
      assert.deepEqual(doc.metadata, {});
      assert.equal(doc.project, null);
      assert.equal(doc.doc_date, null);
      assert.equal(doc.error_message, null);
      assert.equal(originalUser.is_active, true);
      assert.equal(originalUser.name, null);
      assert(originalUser.created_at instanceof Date);
      await rejected(
        'INSERT INTO documents(user_id,r2_key,title,content_hash,environment) VALUES($1,$2,$3,$4,$5)',
        [user, doc.r2_key, 'dup', syntheticHash(), 'test'],
        '23505',
      );
      await rejected("UPDATE documents SET status='invalid' WHERE id=$1", [a], '23514');
      await rejected('UPDATE documents SET user_id=$1 WHERE id=$2', [randomUUID(), a], '23503');
      await rejected('UPDATE documents SET environment=NULL WHERE id=$1', [a], '23502');
      await db.pool.query(
        'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,0,$2,$3,$4)',
        [a, 'content', 'same-hash', syntheticVector],
      );
      await rejected(
        'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,0,$2,$3,$4)',
        [a, 'content', syntheticHash(), syntheticVector],
        '23505',
      );
      await db.pool.query(
        'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,1,$2,$3,$4),($5,0,$2,$3,$4)',
        [a, 'content', 'same-hash', syntheticVector, b],
      );
      await rejected(
        'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,2,$2,$3,$4)',
        [a, 'content', syntheticHash(), '[1,2,3]'],
        '22000',
      );
      await rejected(
        'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,2,$2,$3,$4)',
        [randomUUID(), 'content', syntheticHash(), syntheticVector],
        '23503',
      );
      const chunk = (
        await db.pool.query('SELECT * FROM document_chunks WHERE document_id=$1 LIMIT 1', [a])
      ).rows[0];
      assert.equal(chunk.heading_path, null);
      assert.equal(chunk.token_count, null);
      await rejected(
        "INSERT INTO document_links(source_document_id,target_document_id,link_type) VALUES($1,$1,'explicit')",
        [a],
        '23514',
      );
      await rejected(
        "INSERT INTO document_links(source_document_id,target_document_id,link_type) VALUES($1,$2,'invalid')",
        [a, b],
        '23514',
      );
      await rejected(
        "INSERT INTO document_links(source_document_id,target_document_id,link_type) VALUES($1,$2,'explicit')",
        [a, randomUUID()],
        '23503',
      );
      await db.pool.query(
        "INSERT INTO document_links(source_document_id,target_document_id,link_type) VALUES($1,$2,'explicit'),($2,$1,'explicit'),($1,$2,'semantic'),($2,$3,'entity')",
        [a, b, c],
      );
      await rejected(
        "INSERT INTO document_links(source_document_id,target_document_id,link_type) VALUES($1,$2,'explicit')",
        [a, b],
        '23505',
      );
      assert.equal(
        (await db.pool.query('SELECT weight FROM document_links LIMIT 1')).rows[0].weight,
        1,
      );
      const hash = syntheticHash();
      const token = (
        await db.pool.query(
          'INSERT INTO mcp_tokens(user_id,name,token_prefix,token_hash,allowed_environments) VALUES($1,$2,$3,$4,$5) RETURNING *',
          [user, 'fixture', 'fixture', hash, ['test']],
        )
      ).rows[0];
      assert.deepEqual(token.permissions, ['read', 'write']);
      assert.equal(token.is_active, true);
      assert.equal(token.expires_at, null);
      await rejected(
        'INSERT INTO mcp_tokens(user_id,name,token_prefix,token_hash,allowed_environments) VALUES($1,$2,$3,$4,$5)',
        [user, 'dup', 'fixture', hash, ['test']],
        '23505',
      );
      await rejected(
        'INSERT INTO mcp_tokens(user_id,name,token_prefix,token_hash,allowed_environments) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), 'bad', 'fixture', syntheticHash(), ['test']],
        '23503',
      );
      await db.pool.query(
        "INSERT INTO mcp_audit_logs(user_id,token_id,tool_name) VALUES($1,$2,'fixture')",
        [user, token.id],
      );
      await rejected(
        "INSERT INTO mcp_audit_logs(user_id,token_id,tool_name) VALUES($1,$2,'fixture')",
        [randomUUID(), token.id],
        '23503',
      );
      await db.pool.query('DELETE FROM mcp_tokens WHERE id=$1', [token.id]);
      const audit = (await db.pool.query('SELECT * FROM mcp_audit_logs')).rows[0];
      assert.equal(audit.user_id, user);
      assert.equal(audit.token_id, null);
      // Also exercise the cascade user -> token -> audit reference.
      const nextToken = (
        await db.pool.query(
          'INSERT INTO mcp_tokens(user_id,name,token_prefix,token_hash,allowed_environments) VALUES($1,$2,$3,$4,$5) RETURNING id',
          [user, 'next', 'fixture', syntheticHash(), []],
        )
      ).rows[0].id;
      await db.pool.query(
        "INSERT INTO mcp_audit_logs(user_id,token_id,tool_name) VALUES($1,$2,'fixture')",
        [user, nextToken],
      );
      await db.pool.query('DELETE FROM documents WHERE id=$1', [a]);
      assert.equal(
        (await db.pool.query('SELECT * FROM document_chunks WHERE document_id=$1', [a])).rowCount,
        0,
      );
      assert.equal(
        (
          await db.pool.query(
            'SELECT * FROM document_links WHERE source_document_id=$1 OR target_document_id=$1',
            [a],
          )
        ).rowCount,
        0,
      );
      assert.equal((await db.pool.query('SELECT * FROM documents WHERE id=$1', [b])).rowCount, 1);
      assert.equal((await db.pool.query('SELECT * FROM document_links')).rowCount, 1);
      await db.pool.query('DELETE FROM users WHERE id=$1', [user]);
      for (const table of ['documents', 'document_chunks', 'document_links', 'mcp_tokens'])
        assert.equal((await db.pool.query(`SELECT * FROM ${table}`)).rowCount, 0);
      const audits = await db.pool.query('SELECT user_id,token_id FROM mcp_audit_logs');
      assert.equal(audits.rowCount, 2);
      assert(audits.rows.every((row) => row.user_id === null && row.token_id === null));
    } finally {
      await db.close();
    }
  },
);

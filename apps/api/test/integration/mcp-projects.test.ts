import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDiaryFixture } from '../support/mcp-diary';
import { syntheticHash, syntheticVector } from '../support/fixtures';
test(
  'projects groups indexed documents without chunk multiplication and isolates all scopes',
  { timeout: 90000 },
  async () => {
    const f = await createDiaryFixture();
    const seed = async (
      owner: string,
      env: string,
      project: string | null,
      status: string,
      date: string,
    ) => {
      const {
        rows: [doc],
      } = await f.db.pool.query(
        'INSERT INTO documents(user_id,r2_key,title,content_hash,environment,project,status,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        [
          owner,
          owner + '/' + syntheticHash(),
          'Project note',
          syntheticHash(),
          env,
          project,
          status,
          date,
        ],
      );

      return doc.id;
    };

    try {
      await f.tools.logWork(f.ctx, {
        environment: 'pessoal',
        summary: 'Entry project does not classify diary',
        project: 'entry-only',
        date: '2099-12-01',
      });
      assert.equal((await f.tools.listProjects(f.ctx, {})).projects.length, 0);
      const id = await seed(f.owner, 'pessoal', 'nexus', 'indexed', '2026-01-01T00:00:00Z');
      for (let i = 0; i < 3; i++)
        await f.db.pool.query(
          'INSERT INTO document_chunks(document_id,chunk_index,content,chunk_hash,embedding) VALUES($1,$2,$3,$4,$5::vector)',
          [id, i, 'chunk', syntheticHash(), syntheticVector],
        );
      await seed(f.owner, 'pessoal', 'nexus', 'indexed', '2026-02-01T00:00:00Z');
      await seed(f.owner, 'pessoal', 'newer', 'indexed', '2026-03-01T00:00:00Z');
      await seed(f.owner, 'profissional', 'nexus', 'indexed', '2026-04-01T00:00:00Z');
      for (const status of ['failed', 'pending'])
        await seed(f.owner, 'pessoal', 'excluded', status, '2026-05-01T00:00:00Z');
      await seed(f.owner, 'pessoal', null, 'indexed', '2026-05-01T00:00:00Z');
      await seed(f.other, 'pessoal', 'excluded', 'indexed', '2026-05-01T00:00:00Z');
      await seed(f.owner, 'other', 'excluded', 'indexed', '2026-05-01T00:00:00Z');
      const result = await f.tools.listProjects(f.ctx, {});
      assert.deepEqual(
        result.projects.map((p) => [p.environment, p.project, p.documentCount]),
        [
          ['pessoal', 'newer', 1],
          ['pessoal', 'nexus', 2],
          ['profissional', 'nexus', 1],
        ],
      );
      assert.equal(result.projects[1].lastUpdatedAt, '2026-02-01T00:00:00.000Z');
      const filtered = await f.tools.listProjects(f.ctx, { environment: ' PESSOAL ' });
      assert.equal(filtered.projects.length, 2);
      assert.deepEqual(filtered.allowedEnvironments, ['pessoal', 'profissional']);
      const http = await f.call('tools/call', { name: 'list_projects', arguments: {} });
      assert.equal((await http.json()).result.structuredContent.projects.length, 3);
    } finally {
      await f.close();
    }
  },
);

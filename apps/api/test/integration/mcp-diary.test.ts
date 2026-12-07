import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createDiaryFixture } from '../support/mcp-diary';
import { logWorkResultSchema } from '@nexus/shared';
import { McpToolError } from '../../src/mcp/mcp-tool.error';
import { s3Error } from '../support/storage-fixtures';
test(
  'diary HTTP creates/appends preserved Markdown, immediately searches it and reports saved/index failures',
  { timeout: 90000 },
  async () => {
    const f = await createDiaryFixture('Notas - Project Nexus');
    const input = {
      environment: 'pessoal',
      date: '2099-12-06',
      summary: 'Unique daily control',
      project: 'entry-project',
      tags: ['old'],
    };
    try {
      const first = (
        await (await f.call('tools/call', { name: 'log_work', arguments: input })).json()
      ).result;
      assert.equal(first.isError, false);
      assert.deepEqual(JSON.parse(first.content[0].text), first.structuredContent);
      const result = logWorkResultSchema.parse(first.structuredContent);
      assert(result.createdNewFile);
      assert(result.indexedChunks > 0);
      assert(result.relativePath.startsWith('Notas - Project Nexus/'));
      const object = f.s3.objects.get(result.r2Key)!;
      object.content = object.content.replace(
        'type: daily-log',
        'project: document-project\nextra:\n  keep: true\ntype: daily-log',
      );
      const second = await f.tools.logWork(f.ctx, {
        ...input,
        summary: 'Another daily control',
        project: 'different-entry',
        tags: ['old', 'new'],
      });
      assert(!second.createdNewFile);
      const note = f.parser.parseMarkdownNoteForUpdate(
        result.r2Key,
        f.s3.objects.get(result.r2Key)!.content,
      );
      assert.equal(note.frontmatter.project, 'document-project');
      assert.deepEqual(note.frontmatter.extra, { keep: true });
      assert.deepEqual(note.parsed.tags, ['old', 'new']);
      assert(note.parsed.body.includes('Unique daily control'));
      assert(note.parsed.body.includes('Another daily control'));
      const found = await f.tools.searchMemory(f.ctx, {
        query: 'Another daily control',
        environment: 'pessoal',
      });
      assert(
        found.matches.some(
          (m) => m.r2Key === result.r2Key && m.content.includes('Another daily control'),
        ),
      );
      f.ai.fail = true;
      await assert.rejects(
        f.tools.logWork(f.ctx, { ...input, summary: 'Saved even if indexing fails' }),
        (error: unknown) =>
          error instanceof McpToolError &&
          error.payload.error.code === 'INDEXING_FAILED' &&
          error.payload.error.saved === true,
      );
      assert(f.s3.objects.get(result.r2Key)!.content.includes('Saved even if indexing fails'));
      f.ai.fail = false;
      await f.ingestion.ingestFile(f.owner, result.relativePath);
      object.etag = 'W/"weak"';
      f.s3.objects.set(result.r2Key, object);
      const puts = f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length;
      await assert.rejects(f.tools.logWork(f.ctx, input));
      assert.equal(
        f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length,
        puts,
      );
      for (const fault of [
        s3Error('AccessDenied', 403),
        new Error('network failure'),
        s3Error('NoSuchBucket', 404),
      ]) {
        f.s3.readFault = fault;
        await assert.rejects(f.tools.logWork(f.ctx, { ...input, date: '2099-12-07' }));
        assert.equal(
          f.s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length,
          puts,
        );
      }
    } finally {
      await f.close();
    }
  },
);
test(
  'diary rebases a definitive create race but keeps a committed response loss indeterminate',
  { timeout: 90000 },
  async () => {
    const f = await createDiaryFixture();
    try {
      const date = '2099-01-01';
      const path = f.parser.buildDailyLogRelativePath('pessoal', date);
      const key = f.storage.buildKey(f.owner, path);
      f.s3.beforePut = async () => {
        f.s3.beforePut = undefined;
        f.s3.objects.set(key, {
          etag: '"external"',
          content: `---\nenvironment: pessoal\ntags: [external]\n---\n# Existing\n\nExternal control\n`,
        });
      };

      const result = await f.tools.logWork(f.ctx, {
        summary: 'Merged control',
        environment: 'pessoal',
        date,
      });
      assert(!result.createdNewFile);
      const raw = f.s3.objects.get(key)!.content;
      assert(raw.includes('External control'));
      assert.equal(raw.split('Merged control').length - 1, 1);
      const send = f.s3.send.bind(f.s3);
      const stub = mock.method(f.s3, 'send', async (...args: Parameters<typeof send>) => {
        const output = await send(...args);
        if (args[0].constructor.name === 'PutObjectCommand')
          throw new Error('response lost after commit');

        return output;
      });
      try {
        await assert.rejects(
          f.tools.logWork(f.ctx, {
            summary: 'Unknown write control',
            environment: 'pessoal',
            date: '2099-01-02',
          }),
          (error: unknown) =>
            error instanceof McpToolError &&
            error.payload.error.code === 'WRITE_OUTCOME_UNKNOWN' &&
            error.payload.error.saved === null,
        );
        const unknownKey = f.storage.buildKey(
          f.owner,
          f.parser.buildDailyLogRelativePath('pessoal', '2099-01-02'),
        );
        assert.equal(
          f.s3.objects.get(unknownKey)!.content.split('Unknown write control').length - 1,
          1,
        );
      } finally {
        stub.mock.restore();
      }
    } finally {
      await f.close();
    }
  },
);

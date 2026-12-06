import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MarkdownChunkerService } from './markdown-chunker.service';
const service = new MarkdownChunkerService(128);
test('hierarchy, introduction, skipped levels, empty sections and ATX syntax preserve content', () => {
  const chunks = service.chunkMarkdown(
    'Title',
    'Intro\n# Empty\n## Child\nbody\n### Deep\nleaf\n## Other\n#### detail\n#literal\nlast\n',
  );
  assert.deepEqual(
    chunks.map((c) => c.headingPath),
    ['# Title', '# Empty > ## Child', '# Empty > ## Child > ### Deep', '# Empty > ## Other'],
  );
  assert(chunks[3].content.includes('#### detail\n#literal'));
  assert.deepEqual(service.chunkMarkdown('T', '# a\n## b\n'), []);
  assert.deepEqual(service.chunkMarkdown('T', '  \n'), []);
  assert.equal(service.chunkMarkdown('T', '   # A ##\nbody')[0].headingPath, '# A');
  assert.equal(service.chunkMarkdown('T', '# A\n### C\nx')[0].headingPath, '# A > ### C');
});
for (const fence of ['```', '~~~', '````'])
  test('fence ' + fence + ' protects headers and blank lines', () => {
    const chunks = service.chunkMarkdown(
      'T',
      '# A\n' +
        fence +
        'ts\n# literal\n\n' +
        (fence === '````' ? '```\n' : '') +
        '# still literal\n' +
        fence +
        '\n# B\nbody',
    );
    assert.equal(chunks.length, 2);
    assert(chunks[0].content.includes('# literal\n\n'));
    assert.equal(chunks[1].headingPath, '# B');
    assert.equal(
      service.chunkMarkdown('T', '# A\n' + fence + '\n# not header\n~~~other\n## still code')
        .length,
      1,
    );
  });
test('paragraph boundaries preserve oversized units, fences, CRLF and deterministic context/hash', () => {
  const p = 'p'.repeat(260);
  const body =
    '# A\r\n' + p + '\r\n\r\n' + p + '\r\n\r\n```\r\n' + 'code\r\n\r\n'.repeat(90) + '```';
  const chunks = service.chunkMarkdown('T', body);
  assert.equal(chunks.length, 3);
  assert(chunks[2].tokenCount > 128);
  assert(chunks[2].content.includes('\r\n\r\n'));
  for (const [index, c] of chunks.entries()) {
    assert.equal(c.chunkIndex, index);
    assert.equal(c.tokenCount, Math.ceil(c.content.length / 4));
    assert.equal(c.embeddingInput, `Título: T\nSeção: # A\n\n${c.content}`);
    assert.equal(
      c.chunkHash,
      createHash('sha256').update(`T\n# A\n${c.content.trim()}`).digest('hex'),
    );
  }

  assert.deepEqual(chunks, service.chunkMarkdown('T', body));
  assert.notEqual(chunks[0].chunkHash, service.chunkMarkdown('New', body)[0].chunkHash);
  assert.equal(service.chunkMarkdown('T', '# A\n' + 'x'.repeat(512))[0].tokenCount, 128);
});

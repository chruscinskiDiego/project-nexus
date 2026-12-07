import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoteParserService } from './note-parser.service';
import { inferMetadataFromKey, shouldIgnoreKey } from './storage-key';
import { ownerA } from '../../test/support/storage-fixtures';

const parser = () => new NoteParserService();
const key = (path: string) => `${ownerA}/${path}`;
test('configured vault root preserves physical keys and infers logical paths', () => {
  const root = 'Notas - Project Nexus';
  const service = new NoteParserService(root);
  for (const [path, environment, project] of [
    ['Pessoal/Projetos/Project Nexus/Intro.md', 'pessoal', 'project-nexus'],
    ['Profissional/Projetos/BI Ticket Automation/Intro.md', 'profissional', 'bi-ticket-automation'],
    ['Pessoal/estudos/nota.md', 'pessoal', null],
  ]) {
    const r2Key = key(`${root}/${path}`);
    const note = service.parseMarkdownNote(r2Key, '# Teste\n');
    assert.equal(note.r2Key, r2Key);
    assert.equal(note.environment, environment);
    assert.equal(note.project, project);
    assert.equal(note.contentHash, parser().computeContentHash('# Teste\n'));
  }

  assert.equal(
    service.buildDailyLogRelativePath('Profíssional', '2026-12-05'),
    `${root}/profissional/diario/2026/2026-12-05.md`,
  );
  const daily = service.parseMarkdownNote(
    key(`${root}/Profissional/diario/2026/2026-12-05.md`),
    '---\ndate: 2026-12-05\n---\n# Diário\n',
  );
  assert.equal(daily.docType, 'daily-log');
  assert.equal(daily.docDate, '2026-12-05');
  assert.equal(service.inferMetadataFromKey(key(`${root}/_anexos/a.png`)).isAttachment, true);
  assert.equal(service.inferMetadataFromKey(key(`${root}/_anexos/a.png`)).environment, 'shared');
  for (const path of ['pessoal/a.md', `${root} antigo/pessoal/a.md`, `${root}/pessoal/../a.md`])
    assert.throws(() => service.parseMarkdownNote(key(path), '# Teste'), {
      code: 'INVALID_STORAGE_KEY',
    });
  assert.throws(() => service.parseMarkdownNote(key(`${root}/.obsidian/a.md`), ''), {
    code: 'IGNORED_NOTE',
  });
});
const cases: [string, string, string | null, string, string | null][] = [
  ['profissional/projetos/nexus/arquitetura.md', 'profissional', 'nexus', 'note', null],
  ['profissional/projetos/cliente-x/contrato.md', 'profissional', 'cliente-x', 'note', null],
  ['profissional/diario/2026/2026-12-02.md', 'profissional', null, 'daily-log', '2026-12-02'],
  ['pessoal/estudos/nota.md', 'pessoal', null, 'note', null],
  ['pessoal/projetos/financas/plano.md', 'pessoal', 'financas', 'note', null],
  ['pessoal/diario/2026/2026-12-02.md', 'pessoal', null, 'daily-log', '2026-12-02'],
  ['profissional/projects/Néxus App/nota.md', 'profissional', 'nexus-app', 'note', null],
  ['pessoal/daily/2026/2026-12-02.md', 'pessoal', null, 'daily-log', '2026-12-02'],
  ['pessoal/estudos/2026-12-02.md', 'pessoal', null, 'note', '2026-12-02'],
  ['_anexos/diagrama.png', 'shared', null, 'note', null],
];
for (const [path, environment, project, docType, docDate] of cases) {
  test(`path inference: ${path}`, () => {
    const inferred = inferMetadataFromKey(key(path));
    assert.deepEqual(
      [inferred.environment, inferred.project, inferred.docType, inferred.docDate],
      [environment, project, docType, docDate],
    );
    assert.equal(inferred.r2Key, key(path));
    if (!inferred.isAttachment) {
      const parsed = parser().parseMarkdownNote(key(path), '# Título\n');
      assert.equal(parsed.title, 'Título');
      assert.deepEqual(parsed.tags, []);
    }
  });
}

test('path edge cases, ignores and traversal follow the same policy', () => {
  assert.equal(inferMetadataFromKey(key('profissional/projetos/nota.md')).project, null);
  assert.equal(
    inferMetadataFromKey(key('Profíssional/PROJETOS/Néxus App/nota.md')).project,
    'nexus-app',
  );
  for (const path of [
    '.obsidian/a.md',
    'pessoal/.trash/a.md',
    '.DS_Store',
    '.git/x',
    'pessoal/a.TMP',
    'pessoal/a.CONFLICT-copy.md',
    'pessoal/',
  ]) {
    assert(shouldIgnoreKey(key(path)));
    assert.throws(() => parser().parseMarkdownNote(key(path), ''), { code: 'IGNORED_NOTE' });
  }

  for (const path of ['../note.md', 'pessoal/../note.md', 'pessoal\\..\\note.md'])
    assert.throws(() => parser().parseMarkdownNote(key(path), ''), { code: 'INVALID_STORAGE_KEY' });
  assert.throws(() => parser().parseMarkdownNote('invalid/pessoal/note.md', ''), {
    code: 'INVALID_STORAGE_KEY',
  });
  assert.throws(() => parser().parseMarkdownNote(key('_anexos/a.md'), ''), {
    code: 'UNSUPPORTED_NOTE',
  });
  assert.throws(() => parser().parseMarkdownNote(key('pessoal/image.png'), ''), {
    code: 'UNSUPPORTED_NOTE',
  });
});
test('frontmatter overrides are independent and preserve explicit null and extra metadata', () => {
  const note = parser().parseMarkdownNote(
    key('profissional/diario/2026/2026-12-02.md'),
    '---\ntitle: " Meu título "\nenvironment: Pessoal\nproject: null\ntype: meeting\ndate: null\ntags: [" ação "]\nstatus: draft\naliases: [Alias]\nreviewedAt: 2026-12-02\n---\n# Outro\n',
  );
  assert.deepEqual(
    [note.title, note.environment, note.project, note.docType, note.docDate],
    ['Meu título', 'Pessoal', null, 'meeting', null],
  );
  assert.deepEqual(note.metadata, {
    tags: ['ação'],
    status: 'draft',
    aliases: ['Alias'],
    reviewedAt: '2026-12-02T00:00:00.000Z',
  });
  for (const date of ['2026-12-02', '"2026-12-02"'])
    assert.equal(
      parser().parseMarkdownNote(key('pessoal/a.md'), `---\ndate: ${date}\n---\n`).docDate,
      '2026-12-02',
    );
  assert.equal(
    parser().parseMarkdownNote(key('pessoal/projetos/nexus/a.md'), '---\nproject: Outro\n---\n')
      .project,
    'Outro',
  );
});
test('explicit project null clears an inferred project', () => {
  assert.equal(
    parser().parseMarkdownNote(key('pessoal/projetos/nexus/a.md'), '---\nproject: null\n---\n')
      .project,
    null,
  );
});

test('titles respect H1 outside fences, root overrides and empty notes', () => {
  assert.equal(
    parser().parseMarkdownNote(
      key('pessoal/a.md'),
      '```md\n# Fake\n```\n~~~\n# Fake 2\n~~~\n# Certo ###\n# Depois',
    ).title,
    'Certo',
  );
  assert.equal(parser().parseMarkdownNote(key('pessoal/a.md'), '').title, 'a');
  assert.equal(
    parser().parseMarkdownNote(key('pessoal/a.md'), '---\n# empty\n---\n# Título').title,
    'Título',
  );
  assert.throws(() => parser().parseMarkdownNote(key('a.md'), ''), {
    code: 'MISSING_NOTE_ENVIRONMENT',
  });
  assert.equal(
    parser().parseMarkdownNote(key('a.md'), '---\nenvironment: pessoal\n---\n').environment,
    'pessoal',
  );
  assert.throws(() => parser().parseMarkdownNote(key('pessoal/a.md'), '---\ntitle: null\n---\n'), {
    code: 'INVALID_FRONTMATTER',
  });
});
test('raw bytes and body survive parsing, hash includes YAML, BOM and CRLF', () => {
  const raw = '\uFEFF---\r\ntags: []\r\n---\r\n# A\r\n\r\n';
  const note = parser().parseMarkdownNote(key('pessoal/a.md'), raw);
  assert.equal(note.rawContent, raw);
  assert.equal(note.body, '# A\r\n\r\n');
  assert.match(note.contentHash, /^[a-f0-9]{64}$/);
  assert.notEqual(
    note.contentHash,
    parser().parseMarkdownNote(key('pessoal/a.md'), raw.replace(/\r/g, '')).contentHash,
  );
});

test('serialization preserves normalized metadata, explicit null, safe free keys and literal body', () => {
  const service = parser();
  const fm = {
    title: ' Diário ',
    environment: 'pessoal',
    project: null,
    date: new Date('2026-12-02Z'),
    tags: [' tag '],
    status: 'draft',
    nested: { value: 1 },
    absent: undefined,
  };
  const raw = service.serializeMarkdownNote(fm, '  # H1\ntexto  ');
  assert.equal(raw, service.serializeMarkdownNote(fm, '  # H1\ntexto  '));
  const note = service.parseMarkdownNote(key('pessoal/diario/2026/2026-12-02.md'), raw);
  assert.equal(note.body, '# H1\ntexto\n');
  assert.equal(note.title, 'Diário');
  assert.equal(note.project, null);
  assert.equal(note.docDate, '2026-12-02');
  assert.deepEqual(note.metadata, { tags: ['tag'], status: 'draft', nested: { value: 1 } });
  assert(!raw.includes('undefined'));
  for (const frontmatter of [{ title: 'Literal' }, {}]) {
    const body = '---\nthis is literal\n---\n# Title';
    assert.equal(
      service.parseMarkdownNote(
        key('pessoal/a.md'),
        service.serializeMarkdownNote(frontmatter, body),
      ).body,
      body + '\n',
    );
  }

  const ownProto = JSON.parse('{"__proto__":{"safe":true},"constructor":"own-key"}');
  const reserved = service.parseMarkdownNote(
    key('pessoal/a.md'),
    service.serializeMarkdownNote(ownProto, 'body'),
  );
  assert(Object.hasOwn(reserved.metadata, '__proto__'));
  assert.equal(reserved.metadata.constructor, 'own-key');
  assert.equal(({} as Record<string, unknown>).safe, undefined);
  assert.throws(() => service.serializeMarkdownNote({ title: '' }, ''), {
    code: 'INVALID_FRONTMATTER',
  });
  assert.throws(() => service.serializeMarkdownNote({ extra: { missing: undefined } }, ''), {
    code: 'INVALID_NOTE_METADATA',
  });
});
test('hash delegates to raw UTF8 bytes and daily paths do not depend on clock', () => {
  const service = parser();
  assert.equal(
    service.computeContentHash(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(service.computeContentHash('ação'), service.computeContentHash(Buffer.from('ação')));
  assert.notEqual(service.computeContentHash('a\n'), service.computeContentHash('a\r\n'));
  assert.equal(
    service.buildDailyLogRelativePath('Profíssional', '2026-12-02'),
    'profissional/diario/2026/2026-12-02.md',
  );
  for (const environment of ['', ' ', '..', '.hidden', 'a/b', 'a\\b'])
    assert.throws(() => service.buildDailyLogRelativePath(environment, '2026-12-02'));
  assert.throws(() => service.buildDailyLogRelativePath('pessoal', 'bad'));
});

test('editing API preserves only explicit frontmatter, nested extras, nulls and prior body', () => {
  const parser = new NoteParserService('Notas - Project Nexus');
  const raw =
    '---\nenvironment: pessoal\nproject: null\ntags: [old]\nextra:\n  nested: true\n---\n# Original\n\nOld content.\n';
  const result = parser.parseMarkdownNoteForUpdate(
    '11111111-1111-4111-8111-111111111111/Notas - Project Nexus/pessoal/diario/2026/2026-12-06.md',
    raw,
  );
  assert.equal(result.parsed.docType, 'daily-log');
  assert.equal(result.frontmatter.type, undefined);
  assert.equal(result.frontmatter.title, undefined);
  assert.equal(result.frontmatter.project, null);
  assert.deepEqual(result.frontmatter.extra, { nested: true });
  assert(result.parsed.body.includes('Old content.'));
});

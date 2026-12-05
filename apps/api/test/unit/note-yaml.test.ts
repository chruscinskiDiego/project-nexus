import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readNoteYaml, normalizeNoteMetadata } from '../../src/storage/note-yaml';

test('YAML engines cannot execute code or accept malformed/non-mapping headers', () => {
  const sentinel = '__nexus_yaml_execution__';
  const globalValues = globalThis as unknown as Record<string, unknown>;
  for (const raw of [
    `---javascript\nglobalThis.${sentinel} = true\n---\n`,
    '---json\n{}\n---\n',
    '---\na: !!js/function function(){}\n---\n',
    '---\na: [\n---\n',
    '---\ntitle: hi\n',
    '---\n[a,b]\n---\n',
    '---\n42\n---\n',
    '---\nnull\n---\n',
  ])
    assert.throws(() => readNoteYaml(raw), { code: 'INVALID_FRONTMATTER' });
  assert.equal(globalValues[sentinel], undefined);
  for (const opener of ['---', '---yaml', '---yml'])
    assert.deepEqual(readNoteYaml(`${opener}\na: 1\n---\nbody\n`).data, { a: 1 });
  assert.deepEqual(readNoteYaml('plain\r\n'), { data: {}, body: 'plain\r\n' });
});
test('metadata normalization preserves safe values and aliases, rejects lossy/cyclic values by field', () => {
  assert.deepEqual(
    normalizeNoteMetadata({ at: new Date('2026-12-02Z'), aliases: ['A'], obj: { x: true } }),
    { at: '2026-12-02T00:00:00.000Z', aliases: ['A'], obj: { x: true } },
  );
  const shared = { a: 1 };
  assert.deepEqual(normalizeNoteMetadata({ a: shared, b: shared }), { a: shared, b: shared });
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  for (const invalid of [
    cycle,
    NaN,
    Infinity,
    new Date('bad'),
    new Map(),
    new Set(),
    new Uint8Array([1]),
    () => 1,
    Symbol('a'),
    1n,
    { nested: undefined },
  ])
    assert.throws(
      () => normalizeNoteMetadata({ extra: invalid }),
      (e: unknown) =>
        e instanceof Error && 'code' in e && e.code === 'INVALID_NOTE_METADATA' && 'issues' in e,
    );
  const proto = normalizeNoteMetadata(JSON.parse('{"__proto__":{"polluted":true}}'));
  assert(Object.hasOwn(proto, '__proto__'));
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  const data = readNoteYaml('---\na: &x { value: 1 }\nb: *x\n---\n').data;
  assert.deepEqual(normalizeNoteMetadata(data), { a: { value: 1 }, b: { value: 1 } });
});

test('only top-level undefined can be omitted and JSON normalization rejects accessors', () => {
  assert.deepEqual(normalizeNoteMetadata({ absent: undefined, value: null }, true), {
    value: null,
  });
  assert.throws(() => normalizeNoteMetadata({ array: [undefined] }, true), {
    code: 'INVALID_NOTE_METADATA',
  });
  let accessed = false;
  const data = Object.defineProperty({}, 'getter', {
    enumerable: true,
    get() {
      accessed = true;

      return 1;
    },
  });
  assert.throws(() => normalizeNoteMetadata(data), { code: 'INVALID_NOTE_METADATA' });
  assert.equal(accessed, false);
});

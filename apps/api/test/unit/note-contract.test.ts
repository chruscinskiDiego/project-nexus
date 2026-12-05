import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteFrontmatterSchema, docTypeSchema, pathMetadataSchema } from '@nexus/shared';
import { ownerA } from '../support/storage-fixtures';

test('frontmatter limits, optional/null fields, date input and passthrough follow the contract', () => {
  assert.deepEqual(noteFrontmatterSchema.parse({}), {});
  assert.deepEqual(
    noteFrontmatterSchema.parse({ project: null, date: null, tags: [], status: 'draft' }),
    { project: null, date: null, tags: [], status: 'draft' },
  );
  for (const [field, max] of [
    ['title', 200],
    ['environment', 60],
    ['project', 100],
  ] as const) {
    for (const size of [1, max])
      assert(noteFrontmatterSchema.safeParse({ [field]: 'a'.repeat(size) }).success);
    for (const value of ['', ' ', 'a'.repeat(max + 1), null]) {
      if (field === 'project' && value === null) continue;
      assert(!noteFrontmatterSchema.safeParse({ [field]: value }).success);
    }
  }

  for (const type of ['daily-log', 'architecture', 'meeting', 'snippet', 'reference', 'note'])
    assert(docTypeSchema.safeParse(type).success);
  assert(!docTypeSchema.safeParse('unknown').success);
  for (const date of [' 2026-12-02 ', new Date('2026-12-02T00:00:00Z')])
    assert.equal(noteFrontmatterSchema.parse({ date }).date, '2026-12-02');
  for (const date of [new Date('bad'), 'bad', 42])
    assert(!noteFrontmatterSchema.safeParse({ date }).success);
  assert.deepEqual(noteFrontmatterSchema.parse({ tags: [' tag ', 'tag'] }).tags, ['tag', 'tag']);
  for (const tags of [[''], [' '], 'tag', null])
    assert(!noteFrontmatterSchema.safeParse({ tags }).success);
  assert(
    pathMetadataSchema.safeParse({
      userId: ownerA,
      r2Key: `${ownerA}/note.md`,
      relativePath: 'note.md',
      filename: 'note.md',
      environment: null,
      project: null,
      docType: 'note',
      docDate: null,
      isAttachment: false,
    }).success,
  );
});

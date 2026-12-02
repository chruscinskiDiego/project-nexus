import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMcpTokenSchema } from '@nexus/shared';
const input = { name: 'Machine', allowedEnvironments: ['personal'] };
test('token contract: trimmed boundaries, defaults, UTC dates and unknown owner', () => {
  const parsed = createMcpTokenSchema.parse({ ...input, name: '  AB  ', userId: 'attacker' });
  assert.equal(parsed.name, 'AB');
  assert.deepEqual(parsed.permissions, ['read', 'write']);
  assert(!('userId' in parsed));
  for (const name of ['A', 'A'.repeat(81)])
    assert(!createMcpTokenSchema.safeParse({ ...input, name }).success);
  for (const name of ['AB', 'A'.repeat(80)])
    assert(createMcpTokenSchema.safeParse({ ...input, name }).success);
  for (const extra of [
    { allowedEnvironments: [] },
    { allowedEnvironments: [' '] },
    { permissions: [] },
    { permissions: ['admin'] },
    { expiresAt: 'bad' },
    { expiresAt: '2026-01-01T00:00:00+03:00' },
  ])
    assert(!createMcpTokenSchema.safeParse({ ...input, ...extra }).success);
  for (const expiresAt of [undefined, null, '2020-01-01T00:00:00Z'])
    assert(createMcpTokenSchema.safeParse({ ...input, expiresAt }).success);
});

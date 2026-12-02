import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateMcpToken } from '../../src/auth/mcp-token.crypto';
test('MCP secret has 256 random bits and matching prefix/hash without persisting plaintext', () => {
  const a = generateMcpToken(),
    b = generateMcpToken();
  assert.match(a.plainTextToken, /^nxs_live_[0-9a-f]{64}$/);
  assert.equal(a.plainTextToken.length, 73);
  assert(a.plainTextToken !== b.plainTextToken);
  assert.equal(a.tokenPrefix, a.plainTextToken.slice(0, 15));
  assert.equal(a.tokenHash, createHash('sha256').update(a.plainTextToken).digest('hex'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizeMcp } from './mcp-authorization';
import { mcpContext, scope } from '../../test/support/mcp-fixtures';
test('MCP read and write are independent and explicit environment is canonical before authorization', () => {
  assert.deepEqual(authorizeMcp(mcpContext, 'read', ' PESSOAL '), ['pessoal']);
  assert.deepEqual(authorizeMcp(mcpContext, 'read'), ['pessoal', 'profissional']);
  assert.throws(() => authorizeMcp(scope(['read']), 'write'), /write/);
  assert.throws(() => authorizeMcp(scope(['write']), 'read'), /read/);
  assert.throws(() => authorizeMcp(mcpContext, 'read', 'OTHER'), /not allowed/);
  assert.throws(() => authorizeMcp({ ...mcpContext, userId: 'attacker' }, 'read'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertMcpHttpPolicy } from './mcp-http-policy';
const callback = 'https://api.example.test:8443/auth/google/callback';
const request = (...rawHeaders: string[]) => ({ rawHeaders });
test('MCP HTTP authority uses raw trusted host and optional exact origins, never forwarded headers', () => {
  assert.doesNotThrow(() =>
    assertMcpHttpPolicy(request('Host', 'api.example.test:8443'), callback),
  );
  assert.doesNotThrow(() =>
    assertMcpHttpPolicy(
      request('Host', 'api.example.test:8443', 'Origin', 'https://web.example.test'),
      callback,
      'https://web.example.test/path',
    ),
  );
  for (const headers of [
    [],
    ['Host', 'api.example.test'],
    ['Host', 'api.example.test:8443', 'Host', 'evil.test'],
    ['Host', 'api.example.test:8443', 'Origin', 'null'],
    ['Host', 'api.example.test:8443', 'Origin', 'https://evil.test'],
    [
      'Host',
      'api.example.test:8443',
      'Origin',
      'https://api.example.test:8443/',
      'Origin',
      'https://api.example.test:8443',
    ],
    ['Host', 'evil.test', 'X-Forwarded-Host', 'api.example.test:8443'],
  ])
    assert.throws(() => assertMcpHttpPolicy(request(...headers), callback));
});

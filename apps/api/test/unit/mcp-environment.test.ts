import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvironment, parseSeedEnvironment, parseStorageEnvironment } from '@nexus/shared';
import { authEnv } from '../support/auth-fixtures';
const base = { ...authEnv, DATABASE_URL: 'postgresql://localhost/test' };
test('MCP config validates effective max, defaults, timezone and canonical URL schemes', () => {
  const env = parseEnvironment(base);
  assert.equal(env.MCP_DEFAULT_SEARCH_LIMIT, 10);
  assert.equal(env.MCP_DEFAULT_SIMILARITY_THRESHOLD, 0.65);
  assert.equal(env.MCP_DEFAULT_TIMEZONE, 'America/Sao_Paulo');
  assert.equal(parseEnvironment({ ...base, MCP_MAX_SEARCH_LIMIT: 50 }).MCP_MAX_SEARCH_LIMIT, 50);
  for (const extra of [
    { MCP_DEFAULT_SEARCH_LIMIT: 11, MCP_MAX_SEARCH_LIMIT: 10 },
    { MCP_DEFAULT_SEARCH_LIMIT: 21, MCP_MAX_SEARCH_LIMIT: 50 },
    { MCP_DEFAULT_SIMILARITY_THRESHOLD: 1.1 },
    { MCP_DEFAULT_SIMILARITY_THRESHOLD: 'Infinity' },
    { MCP_MAX_SEARCH_LIMIT: 51 },
    { MCP_DEFAULT_TIMEZONE: 'unknown/zone' },
    { GOOGLE_CALLBACK_URL: 'ftp://example.test/callback' },
    { WEB_APP_URL: 'file:///tmp/page' },
  ])
    assert.throws(() => parseEnvironment({ ...base, ...extra }));
  assert(
    parseSeedEnvironment({ DATABASE_URL: base.DATABASE_URL, ALLOWED_EMAILS: 'owner@example.test' }),
  );
  assert(parseStorageEnvironment({ ...base, MCP_DEFAULT_TIMEZONE: 'unknown/zone' }));
});

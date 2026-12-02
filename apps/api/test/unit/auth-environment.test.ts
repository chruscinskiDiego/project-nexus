import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EnvSchema,
  parseEnvironment,
  parseSeedEnvironment,
  jwtDurationSeconds,
} from '@nexus/shared';
import { authEnv } from '../support/auth-fixtures';
const base = { ...authEnv, DATABASE_URL: 'postgresql://localhost/nexus' };
test('auth env normalizes allowlist and rejects each invalid entry without secrets', () => {
  assert.deepEqual(
    parseEnvironment({ ...base, ALLOWED_EMAILS: ' OWNER@EXAMPLE.TEST , Other@example.test ' })
      .ALLOWED_EMAILS,
    ['owner@example.test', 'other@example.test'],
  );
  for (const ALLOWED_EMAILS of ['', ',', 'good@example.test,invalid', 'owner@example.test,'])
    assert(!EnvSchema.safeParse({ ...base, ALLOWED_EMAILS }).success);
  for (const JWT_SECRET of ['', 'short'])
    assert.throws(() => parseEnvironment({ ...base, JWT_SECRET }), /JWT_SECRET/);
  assert(
    !EnvSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      GOOGLE_CALLBACK_URL: 'http://localhost/callback',
    }).success,
  );
  assert(
    !EnvSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      GOOGLE_CALLBACK_URL: 'invalid-secret-url',
    }).success,
  );
  assert.equal(
    parseSeedEnvironment({ DATABASE_URL: base.DATABASE_URL, ALLOWED_EMAILS: 'owner@example.test' })
      .ALLOWED_EMAILS.length,
    1,
  );
});
test('JWT TTL is explicit positive safe seconds', () => {
  assert.equal(jwtDurationSeconds('7d'), 604800);
  for (const JWT_EXPIRES_IN of ['0s', '-1d', '1.5h', '100', '', '1year', '999999999999999999999w'])
    assert(!EnvSchema.safeParse({ ...base, JWT_EXPIRES_IN }).success);
  for (const JWT_EXPIRES_IN of ['1s', '30m', '1h', '7d', '2w'])
    assert(EnvSchema.safeParse({ ...base, JWT_EXPIRES_IN }).success);
});

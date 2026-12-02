import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  EnvSchema as RawEnvSchema,
  parseEnvironment as rawParseEnvironment,
  parseDatabaseEnvironment,
} from '@nexus/shared';
import { repositoryRoot, rootEnvPath } from '@nexus/shared/node';

import { authEnv } from '../support/auth-fixtures';
const parseEnvironment = (input: Record<string, unknown>) =>
  rawParseEnvironment({ ...authEnv, ...input });
const EnvSchema = {
  safeParse: (input: Record<string, unknown>) => RawEnvSchema.safeParse({ ...authEnv, ...input }),
};

const url = 'postgresql://nexus:private-password@localhost:5432/nexus';

test('requires a PostgreSQL URL with host and database, without leaking values', () => {
  for (const DATABASE_URL of [
    undefined,
    '',
    'invalid-secret',
    'https://localhost/db',
    'postgresql://localhost/',
  ]) {
    assert.throws(
      () => parseEnvironment({ DATABASE_URL }),
      /Invalid environment configuration: DATABASE_URL/,
    );
  }

  assert.equal(parseDatabaseEnvironment({ DATABASE_URL: url }).DATABASE_URL, url);
  assert.equal(
    parseDatabaseEnvironment({
      DATABASE_URL: url.replace('postgresql:', 'postgres:'),
    }).DATABASE_URL.startsWith('postgres:'),
    true,
  );
  try {
    parseEnvironment({ DATABASE_URL: 'https://secret:private-password@localhost/db', PORT: -1 });
    assert.fail('expected invalid configuration');
  } catch (error) {
    assert(error instanceof Error);
    assert(!error.message.includes('private-password'));
    assert(!error.message.includes('https://'));
    assert(error.message.includes('PORT'));
  }
});

test('validates environment/ports, applies documented defaults and strips unrelated process variables', () => {
  const env = parseEnvironment({ DATABASE_URL: url, PATH: '/test' });
  assert.equal(env.PORT, 3000);
  assert.equal(env.POSTGRES_PORT, 5432);
  assert.equal(env.NODE_ENV, 'development');
  assert.equal(env.POSTGRES_USER, 'nexus');
  assert.equal('PATH' in env, false);
  for (const PORT of [0, 65536, 1.5, '', 'abc'])
    assert.equal(EnvSchema.safeParse({ DATABASE_URL: url, PORT }).success, false);
  for (const PORT of [1, '65535'])
    assert.equal(EnvSchema.safeParse({ DATABASE_URL: url, PORT }).success, true);
  for (const NODE_ENV of ['development', 'test', 'production'])
    assert.equal(EnvSchema.safeParse({ DATABASE_URL: url, NODE_ENV }).success, true);
  assert.equal(EnvSchema.safeParse({ DATABASE_URL: url, NODE_ENV: 'other' }).success, false);
  assert.equal(EnvSchema.safeParse({ DATABASE_URL: url, POSTGRES_PORT: 0 }).success, false);
});

test('root env location is independent of cwd; loading preserves process precedence and missing-file tolerance', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'nexus-env-'));
  const file = resolve(directory, '.env');
  writeFileSync(file, 'NEXUS_ENV_PROBE=file\nNEXUS_ENV_FROM_FILE=loaded\n');
  try {
    const helper = require.resolve('@nexus/shared/node');
    const code = `const h=require(process.argv[1]);h.loadRootEnv(process.argv[2]);h.loadRootEnv(process.argv[2]+'.missing');console.log(JSON.stringify([h.repositoryRoot,h.rootEnvPath,process.env.NEXUS_ENV_PROBE,process.env.NEXUS_ENV_FROM_FILE]));`;
    const output = execFileSync(process.execPath, ['-e', code, helper, file], {
      cwd: directory,
      env: { ...process.env, NEXUS_ENV_PROBE: 'process' },
      encoding: 'utf8',
    });
    assert.deepEqual(JSON.parse(output), [repositoryRoot, rootEnvPath, 'process', 'loaded']);
    assert.equal(rootEnvPath, resolve(repositoryRoot, '.env'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

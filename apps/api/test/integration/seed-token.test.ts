import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { repositoryRoot, loadRootEnv } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
const run = promisify(execFile);
loadRootEnv();
test(
  'real npm CLI bootstraps without Google/JWT, reuses user and closes pool',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    const env = {
      PATH: process.env.PATH,
      DATABASE_URL: db.url,
      ALLOWED_EMAILS: 'owner@example.test',
    };
    const args = [
      'run',
      'seed:token',
      '-w',
      'apps/api',
      '--',
      '--email',
      'OWNER@example.test',
      '--name',
      'Notebook',
      '--envs',
      ' Personal ,PERSONAL,work',
    ];
    try {
      await db.migrate();
      const first = await run('npm', args, { cwd: repositoryRoot, env, timeout: 20000 });
      const secret = first.stdout.match(/Bearer Token: Bearer (nxs_live_[a-f0-9]{64})/)?.[1];
      assert(secret, 'token should be returned');
      assert.equal(first.stdout.split(secret!).length, 2);
      assert(first.stdout.includes('não será exibido novamente'));
      await run('npm', args, { cwd: repositoryRoot, env, timeout: 20000 });
      assert.equal((await db.pool.query('SELECT count(*) FROM users')).rows[0].count, '1');
      const rows = (await db.pool.query('SELECT * FROM mcp_tokens')).rows;
      assert.equal(rows.length, 2);
      assert.deepEqual(rows[0].allowed_environments, ['personal', 'work']);
      assert.deepEqual(rows[0].permissions, ['read', 'write']);
      assert(!JSON.stringify(rows).includes(secret!));
      await db.pool.query('UPDATE users SET is_active=false');
      await assert.rejects(run('npm', args, { cwd: repositoryRoot, env, timeout: 20000 }));
      assert.equal((await db.pool.query('SELECT count(*) FROM mcp_tokens')).rows[0].count, '2');
      assert.equal(
        (
          await db.pool.query(
            "SELECT count(*) FROM pg_stat_activity WHERE datname=$1 AND application_name='nexus-api'",
            [db.name],
          )
        ).rows[0].count,
        '0',
      );
    } finally {
      await db.close();
    }
  },
);

test(
  'CLI concurrent first user stays unique and failed issuance rolls back new user',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    try {
      await db.migrate();
      const env = {
        ...process.env,
        DATABASE_URL: db.url,
        ALLOWED_EMAILS: 'owner@example.test,other@example.test',
      };
      const script = resolve(__dirname, '../../src/scripts/seed-token.js');
      const base = [
        script,
        '--email',
        'owner@example.test',
        '--name',
        'Concurrent',
        '--envs',
        'personal',
      ];
      await Promise.all([
        run(process.execPath, base, { env, timeout: 10000 }),
        run(process.execPath, base, { env, timeout: 10000 }),
      ]);
      assert.equal((await db.pool.query('SELECT count(*) FROM users')).rows[0].count, '1');
      assert.equal((await db.pool.query('SELECT count(*) FROM mcp_tokens')).rows[0].count, '2');
      await db.pool.query(
        "ALTER TABLE mcp_tokens ADD CONSTRAINT fixture_reject_token CHECK (name <> 'Fail')",
      );
      await assert.rejects(
        run(
          process.execPath,
          [script, '--email', 'other@example.test', '--name', 'Fail', '--envs', 'personal'],
          { env, timeout: 10000 },
        ),
      );
      assert.equal((await db.pool.query('SELECT count(*) FROM users')).rows[0].count, '1');
    } finally {
      await db.close();
    }
  },
);

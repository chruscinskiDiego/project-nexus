#!/usr/bin/env node
// Final checks from T015/T038/T040. Run in a terminal with Docker/local network access.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const reportFile = join(root, 'specs/001-fundacao-banco-dados/foundation-smoke-results.json');
const report = {
  startedAt: new Date().toISOString(),
  node: process.version,
  checks: [],
  status: 'running',
};
const require = createRequire(import.meta.url);
// Synthetic auth configuration: health probes never perform an OAuth exchange.
Object.assign(process.env, {
  R2_ACCOUNT_ID: 'synthetic-account',
  R2_ACCESS_KEY_ID: 'synthetic-access',
  R2_SECRET_ACCESS_KEY: 'synthetic-secret',
  R2_BUCKET_NAME: 'synthetic-vault',
  R2_ENDPOINT: 'https://synthetic-account.r2.cloudflarestorage.com',
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_CALLBACK_URL: 'https://nexus.example.test/auth/google/callback',
  ALLOWED_EMAILS: 'owner@example.test',
  JWT_SECRET: 'synthetic-jwt-secret-with-more-than-32-characters',
});

if (process.argv.includes('--help')) {
  console.log('Usage: node scripts/validate-foundation.mjs');
  console.log('Checks persistence and API recovery across a PostgreSQL container restart,');
  console.log(
    'then builds/tests a clean copy and starts/stops Studio. Uses only temporary test data.',
  );
  console.log('Results: specs/001-fundacao-banco-dados/foundation-smoke-results.json');
  process.exit(0);
}

async function step(name, action) {
  console.log(`\n[${name}]`);
  try {
    await action();
    report.checks.push({ name, status: 'passed' });
  } catch (error) {
    report.checks.push({
      name,
      status: 'failed',
      code: typeof error?.code === 'string' ? error.code : 'CHECK_FAILED',
    });
    throw error;
  }
}

function command(program, args, cwd = root, env = process.env) {
  return new Promise((accept, reject) => {
    const child = spawn(program, args, { cwd, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? accept() : reject(new Error(`${program} exited with code ${code}`)),
    );
  });
}

function launch(program, args, cwd, env, detached = false) {
  const child = spawn(program, args, { cwd, env, detached, stdio: ['ignore', 'pipe', 'pipe'] });
  child.output = '';
  child.stdout.on('data', (chunk) => {
    child.output = (child.output + chunk).slice(-10000);
  });
  child.stderr.on('data', (chunk) => {
    child.output = (child.output + chunk).slice(-10000);
  });
  child.on('error', (error) => {
    child.launchError = error;
  });

  return child;
}

async function stop(child, group = false) {
  if (!child || child.exitCode !== null || child.signalCode !== null || child.launchError) return;
  const exited = once(child, 'exit');
  const signal = (value) => (group ? process.kill(-child.pid, value) : child.kill(value));
  signal('SIGTERM');
  let timer;
  try {
    await Promise.race([
      exited,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Process shutdown timed out')), 10000);
      }),
    ]);
  } catch (error) {
    signal('SIGKILL');
    await exited;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function unusedPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((accept, reject) =>
    server.close((error) => (error ? reject(error) : accept())),
  );

  return port;
}

async function waitFor(check, child) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (child && (child.launchError || child.exitCode !== null || child.signalCode !== null)) {
      throw new Error('Validation process exited before readiness');
    }

    if (await check()) return;
    await delay(200);
  }

  throw new Error('Readiness check timed out');
}

let db;
let api;
let studio;
let clean;
let restorePostgres = false;
let cleanUrl;

try {
  await step('prepare_build', async () => {
    await command('npm', ['run', 'build:api']);
    await command('npm', ['run', 'build:test', '-w', '@nexus/api']);
  });
  const { loadRootEnv } = require('@nexus/shared/node');
  const { parseDatabaseEnvironment } = require('@nexus/shared');
  loadRootEnv();
  const adminUrl = parseDatabaseEnvironment(process.env).DATABASE_URL;
  assert(
    ['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(adminUrl).hostname),
    'The restart validation requires the local Compose database',
  );
  assert.equal(
    Number(new URL(adminUrl).port || 5432),
    Number(process.env.POSTGRES_PORT || 5432),
    'DATABASE_URL and POSTGRES_PORT must address the same local database',
  );
  const { createTestDatabase } = require(
    join(root, 'apps/api/dist-test/test/support/test-database.js'),
  );
  const { insertUser, insertDocument } = require(
    join(root, 'apps/api/dist-test/test/support/fixtures.js'),
  );

  let documentId;
  let endpoint;
  await step('temporary_database', async () => {
    db = await createTestDatabase(adminUrl);
    await db.migrate();
    documentId = await insertDocument(db.pool, await insertUser(db.pool));
    cleanUrl = db.url;
  });
  await step('health_before_restart', async () => {
    const port = await unusedPort();
    endpoint = `http://127.0.0.1:${port}/health`;
    api = launch(process.execPath, [join(root, 'apps/api/dist/main.js')], root, {
      ...process.env,
      DATABASE_URL: db.url,
      PORT: String(port),
    });
    await waitFor(async () => {
      try {
        return (await fetch(endpoint, { signal: AbortSignal.timeout(2000) })).status === 200;
      } catch {
        return false;
      }
    }, api);
    const body = await (await fetch(endpoint)).json();
    report.pgvectorVersion = body.pgvectorVersion;
  });
  await step('health_during_outage', async () => {
    restorePostgres = true;
    await command('docker', ['compose', 'stop', 'postgres']);
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).reason, 'DATABASE_UNAVAILABLE');
  });
  await step('recovery_and_volume_persistence', async () => {
    await command('docker', ['compose', 'up', '-d', '--wait', 'postgres']);
    restorePostgres = false;
    await waitFor(async () => {
      try {
        return (await fetch(endpoint, { signal: AbortSignal.timeout(2000) })).status === 200;
      } catch {
        return false;
      }
    }, api);
    // Same child process throughout: recovery cannot be explained by an API restart.
    assert.equal(api.exitCode, null);
    assert.equal(
      (await db.pool.query('SELECT id FROM documents WHERE id=$1', [documentId])).rowCount,
      1,
    );
  });
  await step('real_pool_shutdown', async () => {
    await stop(api);
    api = undefined;
    const result = await db.pool.query(
      "SELECT count(*) FROM pg_stat_activity WHERE datname=$1 AND application_name='nexus-api'",
      [db.name],
    );
    assert.equal(result.rows[0].count, '0');
  });
  await step('clean_install_build_and_tests', async () => {
    clean = mkdtempSync(join(tmpdir(), 'nexus-foundation-'));
    for (const file of [
      'package.json',
      'package-lock.json',
      'tsconfig.base.json',
      '.env.example',
    ]) {
      cpSync(join(root, file), join(clean, file));
    }

    for (const directory of ['apps', 'packages', 'specs']) {
      cpSync(join(root, directory), join(clean, directory), {
        recursive: true,
        filter: (path) => !/(^|[/\\])(node_modules|dist|dist-test)([/\\]|$)/.test(path),
      });
    }

    const env = { ...process.env, DATABASE_URL: cleanUrl };
    const lock = readFileSync(join(clean, 'package-lock.json'), 'utf8');
    await command('npm', ['install'], clean, env);
    assert.equal(readFileSync(join(clean, 'package-lock.json'), 'utf8'), lock);
    await command('npm', ['run', 'build:api'], clean, env);
    await command('npm', ['run', 'test:unit', '-w', '@nexus/api'], clean, env);
    await command('npm', ['run', 'test:integration', '-w', '@nexus/api'], clean, env);
    await command('npm', ['run', 'db:migrate'], clean, env);
    const journal = readFileSync(join(clean, 'apps/api/drizzle/meta/_journal.json'), 'utf8');
    await command('npm', ['run', 'db:generate'], clean, env);
    assert.equal(readFileSync(join(clean, 'apps/api/drizzle/meta/_journal.json'), 'utf8'), journal);
  });
  await step('clean_studio_start_stop', async () => {
    const port = await unusedPort();
    studio = launch(
      'npm',
      ['run', 'db:studio', '-w', '@nexus/api', '--', `--port=${port}`, '--host=127.0.0.1'],
      clean,
      { ...process.env, DATABASE_URL: cleanUrl },
      true,
    );
    await waitFor(async () => studio.output.includes('Drizzle Studio is up and running'), studio);
    await stop(studio, true);
    studio = undefined;
  });
} catch {
  report.status = 'failed';
  process.exitCode = 1;
  console.error('\nValidation interrupted. See the failed step and command output above.');
} finally {
  // Restore the one local service intentionally stopped, even if an assertion failed.
  for (const [name, action] of [
    ['cleanup_api', () => stop(api)],
    ['cleanup_studio', () => stop(studio, true)],
    [
      'restore_postgres',
      () =>
        restorePostgres
          ? command('docker', ['compose', 'up', '-d', '--wait', 'postgres'])
          : undefined,
    ],
    ['cleanup_temporary_database', () => db?.close()],
    [
      'cleanup_temporary_copy',
      () => (clean ? rmSync(clean, { recursive: true, force: true }) : undefined),
    ],
  ]) {
    try {
      await action();
    } catch {
      report.checks.push({ name, status: 'failed' });
      report.status = 'failed';
      process.exitCode = 1;
    }
  }

  report.finishedAt = new Date().toISOString();
  if (report.status !== 'failed') report.status = 'passed';
  writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  console.log(`\nResult: ${report.status}. Saved to ${reportFile}`);
}

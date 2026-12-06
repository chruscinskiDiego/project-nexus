import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { loadRootEnv, repositoryRoot } from '@nexus/shared/node';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';
import { authEnv } from '../support/auth-fixtures';
loadRootEnv();
const execute = promisify(execFile);
test(
  'tsx CLI loads compiled Nest metadata, validates real users and exits cleanly without external calls',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    try {
      await db.migrate();
      const id = await insertUser(db.pool);
      await execute('npm', ['run', 'build', '-w', 'apps/api'], {
        cwd: repositoryRoot,
        timeout: 60000,
      });
      const args = [
        'run',
        '--ignore-scripts',
        'ingestion:run',
        '-w',
        'apps/api',
        '--',
        '--user-id',
        id,
        '--file',
        'profissional/image.png',
      ];
      const { stdout } = await execute('npm', args, {
        cwd: repositoryRoot,
        env: { ...process.env, ...authEnv, DATABASE_URL: db.url },
        timeout: 20000,
      });
      const line = stdout.split('\n').find((l) => l.startsWith('{'));
      assert(line);
      assert.equal(JSON.parse(line).action, 'ignored');
      await assert.rejects(() =>
        execute('npm', [...args.slice(0, -3), '00000000-0000-4000-8000-000000000001', '--all'], {
          cwd: repositoryRoot,
          env: { ...process.env, ...authEnv, DATABASE_URL: db.url },
          timeout: 20000,
        }),
      );
      const port = 32500 + Math.floor(Math.random() * 1000);
      const child = spawn(
        process.execPath,
        ['--import', 'tsx', 'apps/api/src/scripts/genkit-dev.ts'],
        {
          cwd: repositoryRoot,
          env: {
            ...process.env,
            ...authEnv,
            DATABASE_URL: db.url,
            GENKIT_ENV: 'dev',
            GENKIT_REFLECTION_PORT: String(port),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      let output = '';
      let stderr = '';
      let stopped = false;
      const exited = new Promise<void>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code, signal) => {
          stopped = true;
          if (code === 0 || signal === 'SIGTERM') resolve();
          else reject(new Error('runtime exit: ' + stderr));
        });
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Runtime not ready: ' + stderr)), 10000);
          child.stdout.on('data', (data) => {
            output += data.toString();
            if (output.includes('Genkit ingestion runtime ready')) {
              clearTimeout(timer);
              resolve();
            }
          });
          child.stderr.on('data', (data) => (stderr += data.toString()));
        });
        let response: Response | undefined;
        for (let i = 0; i < 20; i++) {
          try {
            response = await fetch('http://127.0.0.1:' + port + '/api/__health');
            if (response.ok) break;
          } catch {
            // Reflection may still be binding its loopback port.
          }

          await new Promise((r) => setTimeout(r, 50));
        }

        assert(response?.ok);
        const action = await fetch('http://127.0.0.1:' + port + '/api/runAction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: '/flow/ingestDocument',
            input: { userId: id, relativePath: 'profissional/image.png', force: false },
          }),
        });
        assert.equal(action.status, 200);
        const body = await action.json();
        assert.equal(body.result.action, 'ignored');
        assert(action.headers.get('x-genkit-trace-id'));
        child.kill('SIGTERM');
        await exited;
        assert(stopped);
      } finally {
        child.kill('SIGKILL');
        await exited.catch(() => {});
      }
    } finally {
      await db.close();
    }
  },
);

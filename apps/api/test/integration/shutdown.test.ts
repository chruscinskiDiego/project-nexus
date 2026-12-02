import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { createTestDatabase } from '../support/test-database';

loadRootEnv();
const admin = parseDatabaseEnvironment(process.env).DATABASE_URL;

test(
  'SIGINT and SIGTERM close real application pools and allow a new process',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(admin);
    try {
      await db.migrate();
      for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        const child = fork(resolve(__dirname, '../support/application-process.js'), [], {
          env: { ...process.env, DATABASE_URL: db.url, PORT: '3000' },
          stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        });
        let stderr = '';
        child.stderr?.on('data', (data) => {
          stderr += String(data);
        });
        try {
          const [message] = await Promise.race([
            once(child, 'message'),
            once(child, 'exit').then(() => {
              throw new Error(`Application exited before readiness: ${stderr}`);
            }),
            new Promise<never>((_, reject) => {
              const t = setTimeout(
                () => reject(new Error('Application readiness timed out')),
                10000,
              );
              t.unref();
            }),
          ]);
          assert(
            typeof message === 'object' &&
              message !== null &&
              'url' in message &&
              typeof message.url === 'string',
          );
          assert.equal((await fetch(`${message.url}/health`)).status, 200);
          assert.equal(
            Number(
              (
                await db.pool.query(
                  "SELECT count(*) FROM pg_stat_activity WHERE datname=$1 AND application_name='nexus-api'",
                  [db.name],
                )
              ).rows[0].count,
            ) > 0,
            true,
          );
          const stopped = once(child, 'exit');
          child.kill(signal);
          await Promise.race([
            stopped,
            new Promise<never>((_, reject) => {
              const t = setTimeout(() => reject(new Error('Shutdown timed out')), 10000);
              t.unref();
            }),
          ]);
          const count = (
            await db.pool.query(
              "SELECT count(*) FROM pg_stat_activity WHERE datname=$1 AND application_name='nexus-api'",
              [db.name],
            )
          ).rows[0].count;
          assert.equal(count, '0');
        } finally {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill('SIGKILL');
            await once(child, 'exit');
          }
        }
      }
    } finally {
      await db.close();
    }
  },
);

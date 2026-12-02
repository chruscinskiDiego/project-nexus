import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { repositoryRoot } from '@nexus/shared/node';

const execute = promisify(execFile);

export async function createTestDatabase(administrativeUrl: string) {
  const name = `nexus_test_${randomBytes(12).toString('hex')}`;
  const admin = new Pool({ connectionString: administrativeUrl, connectionTimeoutMillis: 3000 });
  admin.on('error', () => {}); // Expected during deliberate container restart probes.
  const target = new URL(administrativeUrl);
  target.pathname = `/${name}`;
  let created = false;
  let closed = false;
  const pool = new Pool({ connectionString: target.href, connectionTimeoutMillis: 3000 });
  pool.on('error', () => {});
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
  } catch (error) {
    await Promise.all([pool.end(), admin.end()]);
    throw error;
  }

  return {
    name,
    url: target.href,
    pool,
    async migrate() {
      // Process env overrides .env; never run migrations against the developer database.
      await execute('npm', ['run', 'db:migrate', '-w', '@nexus/api'], {
        cwd: repositoryRoot,
        env: { ...process.env, DATABASE_URL: target.href },
        timeout: 60000,
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      try {
        await pool.end();
        if (created && /^nexus_test_[a-f0-9]{24}$/.test(name)) {
          await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        }
      } finally {
        await admin.end();
      }
    },
  };
}

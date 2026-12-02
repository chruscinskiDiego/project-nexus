import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
const run = promisify(execFile);
test('seed parser rejects malformed flags and unauthorized email without secret output', async () => {
  const base = ['--email', 'owner@example.test', '--name', 'Machine', '--envs', 'personal'];
  for (const args of [
    [],
    ['--unknown', 'x'],
    [...base, '--email', 'owner@example.test'],
    [...base, 'positional'],
    [...base, '--permissions', 'admin'],
    ['--email', 'outside@example.test', '--name', 'Machine', '--envs', 'personal'],
  ]) {
    try {
      await run(
        process.execPath,
        [resolve(__dirname, '../../src/scripts/seed-token.js'), ...args],
        {
          env: {
            ...process.env,
            DATABASE_URL: 'postgresql://localhost/unreachable',
            ALLOWED_EMAILS: 'owner@example.test',
          },
          timeout: 10000,
        },
      );
      assert.fail('expected failure');
    } catch (error) {
      const e = error as Error & { code: number; stdout: string; stderr: string };
      assert.equal(e.code, 1);
      assert.match(e.stderr, /Invalid seed arguments|Email not allowed/);
      assert(!e.stdout.includes('nxs_live_'));
      assert(!e.stderr.includes('postgresql:'));
    }
  }
});

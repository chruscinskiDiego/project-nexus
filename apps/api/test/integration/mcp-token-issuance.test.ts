import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createHash } from 'node:crypto';
import { parseDatabaseEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import * as schema from '../../src/database/schema';
import { issueMcpToken } from '../../src/mcp-tokens/mcp-token-issuance';
import { createTestDatabase } from '../support/test-database';
import { insertUser } from '../support/fixtures';
loadRootEnv();
test(
  'common issuer persists only hash and canonical scope, and rolls back with caller',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    try {
      await db.migrate();
      const orm = drizzle(db.pool, { schema });
      const userId = await insertUser(db.pool);
      const token = await issueMcpToken(orm, userId, {
        name: ' Machine ',
        allowedEnvironments: [' Personal ', 'PERSONAL'],
        permissions: ['write'],
      });
      assert.deepEqual(token.allowedEnvironments, ['personal']);
      assert.deepEqual(token.permissions, ['write']);
      assert.equal(token.lastUsedAt, null);
      const row = (await db.pool.query('SELECT * FROM mcp_tokens WHERE id=$1', [token.id])).rows[0];
      assert.equal(row.token_hash, createHash('sha256').update(token.plainTextToken).digest('hex'));
      assert(!JSON.stringify(row).includes(token.plainTextToken));
      assert(!('tokenHash' in token));
      await assert.rejects(
        orm.transaction(async (tx) => {
          await issueMcpToken(tx, userId, { name: 'Rollback', allowedEnvironments: ['x'] });
          throw Error('rollback');
        }),
      );
      assert.equal((await db.pool.query('SELECT count(*) FROM mcp_tokens')).rows[0].count, '1');
    } finally {
      await db.close();
    }
  },
);

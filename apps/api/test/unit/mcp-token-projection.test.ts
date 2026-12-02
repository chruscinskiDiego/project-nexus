import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { DrizzleDb } from '../../src/database/database.provider';
import { McpTokensService } from '../../src/mcp-tokens/mcp-tokens.service';
test('administrative list passes an explicit projection without hash to the database', async () => {
  let selected: string[] = [];
  const db = {
    select: (columns: Record<string, unknown>) => {
      selected = Object.keys(columns);

      return { from: () => ({ where: () => ({ orderBy: async () => [] }) }) };
    },
  } as unknown as DrizzleDb;
  assert.deepEqual(await new McpTokensService(db).list(randomUUID()), []);
  assert.equal(selected.length, 9);
  assert(!selected.includes('tokenHash'));
  assert(!selected.includes('userId'));
});

test('revoke mutation includes both token and owner in its database predicate', async () => {
  let query: { sql: string; params: unknown[] } | undefined;
  const owner = randomUUID(),
    token = randomUUID();
  const db = {
    update: () => ({
      set: () => ({
        where: (condition: SQL) => {
          query = new PgDialect().sqlToQuery(condition);

          return { returning: async () => [] };
        },
      }),
    }),
  } as unknown as DrizzleDb;
  await assert.rejects(new McpTokensService(db).revoke(owner, token), /Token not found/);
  assert(query);
  assert.deepEqual(query.params, [token, owner]);
  assert.match(query.sql, /"id".*and.*"user_id"/);
});

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Logger, type ExecutionContext } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DrizzleDb } from '../../src/database/database.provider';
import { McpTokenGuard } from '../../src/auth/guards/mcp-token.guard';
import { generateMcpToken } from '../../src/auth/mcp-token.crypto';
test('MCP guard validates scope/expiry and dispatches nonblocking use update with safe warning', async () => {
  const token = generateMcpToken();
  let row: unknown = {
    userId: randomUUID(),
    tokenId: randomUUID(),
    allowedEnvironments: ['personal'],
    permissions: ['read'],
    expiresAt: null,
  };
  let updates = 0;
  const db = {
    select: () => ({
      from: () => ({
        innerJoin: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          execute: () => {
            updates++;

            return Promise.reject(Error(token.plainTextToken));
          },
        }),
      }),
    }),
  } as unknown as DrizzleDb;
  const guard = new McpTokenGuard(db);
  let request: Record<string, unknown> = {};
  const ctx = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  const warn = mock.method(Logger.prototype, 'warn', () => {});
  try {
    for (const authorization of [
      undefined,
      'Bearer wrong',
      'Bearer ' + token.plainTextToken + ' extra',
      'Bearer ' + 'nxs_live_' + 'g'.repeat(64),
    ]) {
      request = { headers: { authorization }, rawHeaders: [] };
      await assert.rejects(guard.canActivate(ctx), /Invalid MCP token/);
    }

    request = { headers: { authorization: 'Bearer ' + token.plainTextToken }, rawHeaders: [] };
    assert.equal(await guard.canActivate(ctx), true);
    await new Promise((r) => setImmediate(r));
    assert.equal(updates, 1);
    assert.equal(warn.mock.callCount(), 1);
    assert(!JSON.stringify(warn.mock.calls).includes(token.plainTextToken));
    assert.deepEqual((request.mcpAuth as { permissions: string[] }).permissions, ['read']);
    const original = row as Record<string, unknown>;
    for (const change of [
      { expiresAt: new Date(Date.now() - 1) },
      { allowedEnvironments: [] },
      { allowedEnvironments: [' Personal '] },
      { permissions: ['admin'] },
    ]) {
      row = { ...original, ...change };
      request = { headers: { authorization: 'Bearer ' + token.plainTextToken }, rawHeaders: [] };
      await assert.rejects(guard.canActivate(ctx));
      assert(!request.mcpAuth);
    }

    const clock = mock.method(Date, 'now', () => 1700000000000);
    row = { ...original, expiresAt: new Date(1700000000000) };
    try {
      await assert.rejects(guard.canActivate(ctx), /MCP token expired/);
    } finally {
      clock.mock.restore();
    }

    request = {
      headers: { authorization: 'Bearer ' + token.plainTextToken },
      rawHeaders: ['Authorization', 'a', 'authorization', 'b'],
    };
    await assert.rejects(guard.canActivate(ctx), /Invalid MCP token/);
    request = { headers: { authorization: 'Bearer ' + token.plainTextToken }, rawHeaders: [] };
    row = undefined;
    await assert.rejects(guard.canActivate(ctx), /Invalid or revoked MCP token/);
    assert.equal(updates, 1);
  } finally {
    warn.mock.restore();
  }
});

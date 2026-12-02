import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { McpTokensController } from '../../src/mcp-tokens/mcp-tokens.controller';
import { McpTokensService } from '../../src/mcp-tokens/mcp-tokens.service';
import { JwtAuthGuard } from '../../src/auth/guards/jwt-auth.guard';
import { configureHttp } from '../../src/configure-http';
import { authEnv } from '../support/auth-fixtures';
test('token HTTP routes require administrative guard and validate inputs/statuses', async () => {
  const id = randomUUID();
  const summary = {
    id,
    name: 'Machine',
    tokenPrefix: 'nxs_live_123456',
    allowedEnvironments: ['x'],
    permissions: ['read'],
    isActive: true,
    expiresAt: null,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };
  const m = await Test.createTestingModule({
    controllers: [McpTokensController],
    providers: [
      { provide: ConfigService, useValue: new ConfigService(authEnv) },
      {
        provide: McpTokensService,
        useValue: {
          create: async () => ({ ...summary, plainTextToken: 'nxs_live_' + 'a'.repeat(64) }),
          list: async () => [summary],
          revoke: async () => ({ id, revoked: true }),
        },
      },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate: (c: ExecutionContext) => {
        const req = c.switchToHttp().getRequest();
        if (req.headers.authorization !== 'Bearer synthetic-jwt') throw new UnauthorizedException();
        req.user = { id };

        return true;
      },
    })
    .compile();
  const app = m.createNestApplication({ logger: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  try {
    const url = await app.getUrl();
    const headers = { Authorization: 'Bearer synthetic-jwt', 'Content-Type': 'application/json' };
    for (const [path, method] of [
      ['/mcp-tokens', 'GET'],
      ['/mcp-tokens', 'POST'],
      ['/mcp-tokens/' + id, 'DELETE'],
    ]) {
      assert.equal((await fetch(url + path, { method })).status, 401);
      assert.equal(
        (
          await fetch(url + path, {
            method,
            headers: { Authorization: 'Bearer nxs_live_' + 'a'.repeat(64) },
          })
        ).status,
        401,
      );
    }

    assert.equal((await fetch(url + '/mcp-tokens', { headers })).status, 200);
    assert.equal(
      (
        await fetch(url + '/mcp-tokens', {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: 'Machine', allowedEnvironments: ['x'] }),
        })
      ).status,
      201,
    );
    assert.equal(
      (await fetch(url + '/mcp-tokens', { method: 'POST', headers, body: '{}' })).status,
      400,
    );
    assert.equal(
      (await fetch(url + '/mcp-tokens/' + id, { method: 'DELETE', headers })).status,
      200,
    );
    assert.equal(
      (await fetch(url + '/mcp-tokens/invalid', { method: 'DELETE', headers })).status,
      400,
    );
  } finally {
    await app.close();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { McpWhoamiController } from '../../src/mcp-tokens/mcp-whoami.controller';
import { McpTokenGuard } from '../../src/auth/guards/mcp-token.guard';
import { configureHttp } from '../../src/configure-http';
import { authEnv } from '../support/auth-fixtures';
test('whoami exposes only the authenticated context under its exclusive guard', async () => {
  const context = {
    userId: randomUUID(),
    tokenId: randomUUID(),
    allowedEnvironments: ['personal'],
    permissions: ['read'],
  };
  const m = await Test.createTestingModule({
    controllers: [McpWhoamiController],
    providers: [{ provide: ConfigService, useValue: new ConfigService(authEnv) }],
  })
    .overrideGuard(McpTokenGuard)
    .useValue({
      canActivate: (ctx: ExecutionContext) => {
        const req = ctx.switchToHttp().getRequest();
        if (req.headers.authorization !== 'Bearer mcp-fixture')
          throw new UnauthorizedException('Invalid MCP token');
        req.mcpAuth = context;

        return true;
      },
    })
    .compile();
  const app = m.createNestApplication({ logger: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  try {
    const url = await app.getUrl();
    assert.equal((await fetch(url + '/mcp/whoami')).status, 401);
    const result = await fetch(url + '/mcp/whoami?userId=other', {
      headers: { Authorization: 'Bearer mcp-fixture' },
    });
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), context);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  } finally {
    await app.close();
  }
});

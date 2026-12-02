import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GoogleOAuthGuard } from '../../src/auth/guards/google-oauth.guard';
import { AuthService } from '../../src/auth/auth.service';
import { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { DatabaseModule } from '../../src/database/database.module';
import { AuthModule } from '../../src/auth/auth.module';
import { ConfigModule } from '@nestjs/config';
import { DRIZZLE_DB } from '../../src/database/database.provider';
import { configureHttp } from '../../src/configure-http';
import { parseEnvironment } from '@nexus/shared';
import { authEnv } from '../support/auth-fixtures';
test('OAuth starts with bound state and rejects malformed callbacks before database access', async () => {
  const m = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: (input) =>
          parseEnvironment({ ...input, DATABASE_URL: 'postgresql://localhost/fixture' }),
      }),
      DatabaseModule,
      AuthModule,
    ],
    providers: [{ provide: DRIZZLE_DB, useValue: {} }],
  })
    .overrideProvider(DRIZZLE_DB)
    .useValue({})
    .compile();
  const app = m.createNestApplication({ logger: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  try {
    const url = await app.getUrl();
    const start = await fetch(url + '/auth/google?redirect=web', { redirect: 'manual' });
    assert.equal(start.status, 302);
    assert(start.headers.get('set-cookie')?.includes('HttpOnly'));
    const target = new URL(start.headers.get('location')!);
    assert(target.searchParams.get('state'));
    assert(target.searchParams.get('scope')?.includes('email'));
    const cookie = start.headers.get('set-cookie')!.split(';')[0];
    const forged = cookie.slice(0, -1) + (cookie.endsWith('A') ? 'B' : 'A');
    assert.equal(
      (
        await fetch(
          url + '/auth/google/callback?code=unused&state=' + target.searchParams.get('state'),
          { redirect: 'manual', headers: { Cookie: forged } },
        )
      ).status,
      401,
    );
    assert.equal(
      (await fetch(url + '/auth/google?redirect=evil', { redirect: 'manual' })).status,
      400,
    );
    for (const suffix of ['', '?error=access_denied', '?code=x&state=x'])
      assert.equal(
        (await fetch(url + '/auth/google/callback' + suffix, { redirect: 'manual' })).status,
        401,
      );
    for (const path of ['/auth/google/callback/', '/AUTH/GOOGLE/CALLBACK']) {
      const denied = await fetch(url + path, { redirect: 'manual' });
      assert.equal(denied.status, 401);
      assert.equal(denied.headers.get('cache-control'), 'no-store');
      assert.equal(denied.headers.get('referrer-policy'), 'no-referrer');
    }

    assert.equal((await fetch(url + '/auth/me')).status, 401);
  } finally {
    await app.close();
  }
});

test('OAuth callback JSON/web uses bound mode and configured base path, never returnTo query', async () => {
  const user = {
    id: randomUUID(),
    email: 'owner@example.test',
    name: null,
    avatarUrl: null,
    lastLoginAt: null,
  };
  let mode: 'json' | 'web' = 'json';
  const config = new ConfigService(
    parseEnvironment({
      ...authEnv,
      DATABASE_URL: 'postgresql://localhost/fixture',
      WEB_APP_URL: 'https://web.example.test/prefix?discard=yes#fragment',
    }),
  );
  const m = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: (input) =>
          parseEnvironment({ ...input, DATABASE_URL: 'postgresql://localhost/fixture' }),
      }),
      DatabaseModule,
      AuthModule,
    ],
  })
    .overrideProvider(ConfigService)
    .useValue(config)
    .overrideProvider(DRIZZLE_DB)
    .useValue({})
    .overrideProvider(AuthService)
    .useValue({ login: async () => ({ accessToken: 'synthetic.jwt.token', user }) })
    .overrideGuard(GoogleOAuthGuard)
    .useValue({
      canActivate: (ctx: ExecutionContext) => {
        const req = ctx.switchToHttp().getRequest();
        req.user = user;
        req.oauthMode = mode;

        return true;
      },
    })
    .compile();
  const app = m.createNestApplication({ logger: false });
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  try {
    const url = await app.getUrl();
    const json = await fetch(url + '/auth/google/callback?redirect=web', { redirect: 'manual' });
    assert.equal(json.status, 200);
    assert.deepEqual(await json.json(), { accessToken: 'synthetic.jwt.token', user });
    assert.equal(json.headers.get('cache-control'), 'no-store');
    mode = 'web';
    const web = await fetch(url + '/auth/google/callback?returnTo=https://attacker.example.test', {
      redirect: 'manual',
    });
    assert.equal(web.status, 302);
    const target = new URL(web.headers.get('location')!);
    assert.equal(target.origin, 'https://web.example.test');
    assert.equal(target.pathname, '/prefix/auth/callback');
    assert.equal(target.searchParams.get('token'), 'synthetic.jwt.token');
    assert.equal(target.searchParams.has('discard'), false);
    assert.equal(target.hash, '');
    config.set('WEB_APP_URL', undefined);
    delete process.env.WEB_APP_URL;
    assert.equal((await fetch(url + '/auth/google/callback', { redirect: 'manual' })).status, 200);
  } finally {
    await app.close();
  }
});

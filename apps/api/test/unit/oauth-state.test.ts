import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { AuthRequest } from '../../src/auth/auth-request.types';
import { OAuthStateService, oauthCookieName } from '../../src/auth/oauth-state';
import { authEnv } from '../support/auth-fixtures';
test('OAuth state binds mode, nonce and expiry and clears on all callbacks', () => {
  const state = new OAuthStateService(new ConfigService(authEnv));
  let cookie = '';
  let clears = 0;
  const res = {
    cookie: (_n: string, v: string) => {
      cookie = v;
    },
    clearCookie: () => {
      clears++;
    },
  } as unknown as Response;
  const nonce = state.issue(res, 'web');
  const req = {
    signedCookies: { [oauthCookieName]: cookie },
    query: { state: nonce, code: 'code' },
  } as unknown as AuthRequest;
  assert.equal(state.consume(req, res), 'web');
  for (const patch of [
    { signedCookies: {} },
    { signedCookies: { [oauthCookieName]: false } },
    { query: { state: 'bad', code: 'code' } },
    { query: { state: [nonce, nonce], code: 'code' } },
    { query: { state: nonce, error: 'access_denied' } },
    {
      signedCookies: { [oauthCookieName]: JSON.stringify({ ...JSON.parse(cookie), expiresAt: 0 }) },
    },
  ]) {
    assert.throws(
      () => state.consume({ ...req, ...patch } as AuthRequest, res),
      /Invalid OAuth state/,
    );
  }

  assert.equal(clears, 7);
});

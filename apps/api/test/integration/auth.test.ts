import '../support/install-auth-env';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { drizzle } from 'drizzle-orm/node-postgres';
import { parseDatabaseEnvironment, parseEnvironment } from '@nexus/shared';
import { loadRootEnv } from '@nexus/shared/node';
import { GoogleStrategy } from '../../src/auth/strategies/google.strategy';
import type { Profile } from 'passport-google-oauth20';
import { AuthService } from '../../src/auth/auth.service';
import * as schema from '../../src/database/schema';
import { issueMcpToken } from '../../src/mcp-tokens/mcp-token-issuance';
import { createTestDatabase } from '../support/test-database';
import { authEnv, googleProfile } from '../support/auth-fixtures';
loadRootEnv();
test(
  'Google admission, stable seed linking, collision and concurrent first login',
  { timeout: 90000 },
  async () => {
    const db = await createTestDatabase(parseDatabaseEnvironment(process.env).DATABASE_URL);
    try {
      await db.migrate();
      const orm = drizzle(db.pool, { schema });
      const service = new AuthService(
        orm,
        new ConfigService(parseEnvironment({ ...process.env, ...authEnv })),
        new JwtService({
          secret: authEnv.JWT_SECRET,
          signOptions: { algorithm: 'HS256', expiresIn: 604800 },
        }),
      );
      const strategy = new GoogleStrategy(new ConfigService(authEnv), service);
      for (const profile of [
        { id: 'google-owner', emails: [] },
        { id: 'google-owner', emails: [{ value: 'owner@example.test', verified: false }] },
      ])
        await assert.rejects(
          strategy.validate('not-persisted-access', 'not-persisted-refresh', profile as Profile),
          /Invalid Google profile/,
        );
      await assert.rejects(
        service.validateGoogleLogin(googleProfile('outside@example.test')),
        /Email not allowed/,
      );
      assert.equal((await db.pool.query('SELECT count(*) FROM users')).rows[0].count, '0');
      const seed = (
        await db.pool.query(
          "INSERT INTO users(google_id,email) VALUES ('seed:owner@example.test','owner@example.test') RETURNING id",
        )
      ).rows[0];
      const token = await issueMcpToken(orm, seed.id, {
        name: 'Seed',
        allowedEnvironments: ['personal'],
      });
      const user = await service.validateGoogleLogin(googleProfile());
      assert.equal(user.id, seed.id);
      assert.equal(
        (await db.pool.query('SELECT google_id FROM users WHERE id=$1', [seed.id])).rows[0]
          .google_id,
        'google-owner',
      );
      assert.equal(
        (await db.pool.query('SELECT user_id FROM mcp_tokens WHERE id=$1', [token.id])).rows[0]
          .user_id,
        seed.id,
      );
      await assert.rejects(
        service.validateGoogleLogin(googleProfile('owner@example.test', 'different-real-id')),
        /Identity conflict/,
      );
      const result = await Promise.all(
        Array.from({ length: 4 }, () =>
          service.validateGoogleLogin(googleProfile('other@example.test', 'google-other')),
        ),
      );
      assert.equal(new Set(result.map((x) => x.id)).size, 1);
      await assert.rejects(
        service.validateGoogleLogin(googleProfile('other@example.test', 'google-owner')),
        /Identity conflict/,
      );
      await db.pool.query('UPDATE users SET is_active=false WHERE id=$1', [seed.id]);
      await assert.rejects(service.validateGoogleLogin(googleProfile()), /User is inactive/);
    } finally {
      await db.close();
    }
  },
);

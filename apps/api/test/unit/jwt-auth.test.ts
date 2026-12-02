import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JwtService } from '@nestjs/jwt';
import { jwtUserPayloadSchema, jwtDurationSeconds } from '@nexus/shared';
import { randomUUID } from 'node:crypto';
import { authEnv } from '../support/auth-fixtures';
test('signed JWT has explicit seconds, fixed algorithm and required payload/expiration', async () => {
  const jwt = new JwtService({
    secret: authEnv.JWT_SECRET,
    signOptions: { algorithm: 'HS256', expiresIn: jwtDurationSeconds('7d') },
  });
  const token = await jwt.signAsync({ sub: randomUUID(), email: 'owner@example.test' });
  const p = await jwt.verifyAsync(token, { algorithms: ['HS256'] });
  assert(jwtUserPayloadSchema.safeParse(p).success);
  assert.equal(p.exp - p.iat, 604800);
  assert(!jwtUserPayloadSchema.safeParse({ sub: 'invalid', email: 'invalid', exp: 1 }).success);
  await assert.rejects(jwt.verifyAsync(token, { secret: 'wrong', algorithms: ['HS256'] }));
  const expired = await jwt.signAsync(
    { sub: randomUUID(), email: 'owner@example.test' },
    { expiresIn: -1 },
  );
  await assert.rejects(jwt.verifyAsync(expired));
});

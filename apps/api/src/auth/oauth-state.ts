import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Response, CookieOptions } from 'express';
import type { AuthRequest } from './auth-request.types';
export const oauthCookieName = 'nexus_oauth';
export const oauthCookieKey = (secret: string) =>
  createHmac('sha256', secret).update('nexus:oauth-state:v1').digest('hex');
const stateSchema = z.object({
  nonce: z.string().regex(/^[0-9a-f]{64}$/),
  mode: z.enum(['json', 'web']),
  expiresAt: z.number().int(),
});
@Injectable()
export class OAuthStateService {
  constructor(private readonly config: ConfigService) {}
  private options(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: new URL(this.config.getOrThrow<string>('GOOGLE_CALLBACK_URL')).protocol === 'https:',
      path: '/auth/google/callback',
      signed: true,
    };
  }

  issue(res: Response, mode: 'json' | 'web'): string {
    const nonce = randomBytes(32).toString('hex');
    res.cookie(oauthCookieName, JSON.stringify({ nonce, mode, expiresAt: Date.now() + 600000 }), {
      ...this.options(),
      maxAge: 600000,
    });

    return nonce;
  }

  consume(req: AuthRequest, res: Response): 'json' | 'web' {
    res.clearCookie(oauthCookieName, this.options());
    try {
      const cookie: unknown = req.signedCookies?.[oauthCookieName];
      if (typeof cookie !== 'string') throw Error();
      const state = stateSchema.parse(JSON.parse(cookie));
      const received = req.query.state;
      if (
        req.query.error !== undefined ||
        typeof req.query.code !== 'string' ||
        !req.query.code ||
        typeof received !== 'string' ||
        !/^[0-9a-f]{64}$/.test(received) ||
        state.expiresAt <= Date.now() ||
        !timingSafeEqual(Buffer.from(received, 'hex'), Buffer.from(state.nonce, 'hex'))
      )
        throw Error();

      return state.mode;
    } catch {
      throw new UnauthorizedException('Invalid OAuth state');
    }
  }
}

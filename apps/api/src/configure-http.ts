import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import type { Request, Response, NextFunction } from 'express';
import { oauthCookieKey } from './auth/oauth-state';
export function configureHttp(app: INestApplication): void {
  const secret = app.get(ConfigService).getOrThrow<string>('JWT_SECRET');
  app.use(cookieParser(oauthCookieKey(secret)));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (/^\/(auth|mcp-tokens|mcp|ingestion)(\/|$)/i.test(req.path))
      res.setHeader('Cache-Control', 'no-store');
    if (/^\/auth\/google(?:\/|$)/i.test(req.path)) res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
}

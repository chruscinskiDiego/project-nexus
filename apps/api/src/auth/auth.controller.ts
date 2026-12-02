import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { AuthenticatedUser } from '@nexus/shared';
import type { AuthRequest } from './auth-request.types';
import { AuthService } from './auth.service';
import { GoogleOAuthGuard } from './guards/google-oauth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Get('google') @UseGuards(GoogleOAuthGuard) google(): void {}
  @Get('google/callback')
  @UseGuards(GoogleOAuthGuard)
  async callback(
    @Req() req: AuthRequest,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.auth.login(user);
    const web = this.config.get<string>('WEB_APP_URL');
    if (req.oauthMode === 'web' && web) {
      const url = new URL(web);
      url.pathname = url.pathname.replace(/\/$/, '') + '/auth/callback';
      url.search = '';
      url.hash = '';
      url.searchParams.set('token', result.accessToken);
      res.redirect(302, url.toString());
    } else res.json(result);
  }

  @Get('me') @UseGuards(JwtAuthGuard) me(
    @CurrentUser() user: AuthenticatedUser,
  ): AuthenticatedUser {
    return user;
  }
}

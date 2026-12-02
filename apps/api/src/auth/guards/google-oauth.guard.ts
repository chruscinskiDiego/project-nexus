import {
  BadRequestException,
  ExecutionContext,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { OAuthStateService } from '../oauth-state';
import type { AuthRequest } from '../auth-request.types';
@Injectable()
export class GoogleOAuthGuard extends AuthGuard('google') {
  constructor(private readonly state: OAuthStateService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthRequest>(),
      res = context.switchToHttp().getResponse<Response>();
    // Express accepts case/trailing-slash variants; handler metadata is authoritative.
    const handlerPath: unknown = Reflect.getMetadata(PATH_METADATA, context.getHandler());
    if (handlerPath === 'google/callback') req.oauthMode = this.state.consume(req, res);
    else {
      if (req.query.redirect !== undefined && req.query.redirect !== 'web')
        throw new BadRequestException('Invalid redirect mode');
      req.oauthNonce = this.state.issue(res, req.query.redirect === 'web' ? 'web' : 'json');
    }

    try {
      return Boolean(await super.canActivate(context));
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new UnauthorizedException('Google login failed');
    }
  }

  getAuthenticateOptions(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();

    return {
      session: false,
      scope: ['email', 'profile'],
      ...(req.oauthNonce ? { state: req.oauthNonce } : {}),
    };
  }
}

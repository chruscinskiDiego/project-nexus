import { McpTokenGuard } from './guards/mcp-token.guard';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { jwtDurationSeconds } from '@nexus/shared';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { GoogleStrategy } from './strategies/google.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { GoogleOAuthGuard } from './guards/google-oauth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { OAuthStateService } from './oauth-state';
@Module({
  imports: [
    PassportModule.register({ session: false }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: jwtDurationSeconds(config.getOrThrow<string>('JWT_EXPIRES_IN')),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    McpTokenGuard,
    AuthService,
    GoogleStrategy,
    JwtStrategy,
    GoogleOAuthGuard,
    JwtAuthGuard,
    OAuthStateService,
  ],
  exports: [JwtAuthGuard, McpTokenGuard],
})
export class AuthModule {}

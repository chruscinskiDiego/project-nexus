import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { and, eq } from 'drizzle-orm';
import { jwtUserPayloadSchema } from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../../database/database.provider';
import { users } from '../../database/schema';
import { publicUser } from '../auth.service';
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  async validate(payload: unknown) {
    const parsed = jwtUserPayloadSchema.safeParse(payload);
    if (!parsed.success) throw new UnauthorizedException();
    let row: typeof users.$inferSelect | undefined;
    try {
      [row] = await this.db
        .select()
        .from(users)
        .where(and(eq(users.id, parsed.data.sub), eq(users.isActive, true)))
        .limit(1);
    } catch {
      throw new ServiceUnavailableException('Service unavailable');
    }

    if (!row) throw new UnauthorizedException();

    return publicUser(row);
  }
}

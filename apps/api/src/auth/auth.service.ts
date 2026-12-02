import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { and, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthenticatedUser } from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../database/database.provider';
import { users } from '../database/schema';
const profileSchema = z.object({
  googleId: z.string().min(1),
  email: z.string().trim().toLowerCase().email(),
  name: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});
export type GoogleLoginInput = z.infer<typeof profileSchema>;
export function publicUser(row: typeof users.$inferSelect): AuthenticatedUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatarUrl,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  };
}

function databaseCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return;
  if ('code' in error && typeof error.code === 'string') return error.code;
  if ('cause' in error) return databaseCode(error.cause);
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  async validateGoogleLogin(input: GoogleLoginInput): Promise<AuthenticatedUser> {
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) throw new UnauthorizedException('Invalid Google profile');
    const profile = parsed.data;
    if (!this.config.getOrThrow<string[]>('ALLOWED_EMAILS').includes(profile.email))
      throw new ForbiddenException('Email not allowed');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const row = await this.db.transaction(async (tx) => {
          const lookup = () =>
            tx
              .select()
              .from(users)
              .where(or(eq(users.googleId, profile.googleId), eq(users.email, profile.email)))
              .orderBy(users.id)
              .for('update');
          let matches = await lookup();
          const now = new Date();
          if (matches.length === 0) {
            const inserted = await tx
              .insert(users)
              .values({
                googleId: profile.googleId,
                email: profile.email,
                name: profile.name,
                avatarUrl: profile.avatarUrl,
                isActive: true,
                lastLoginAt: now,
              })
              .onConflictDoNothing()
              .returning();
            if (inserted[0]) return inserted[0];
            matches = await lookup();
          }

          if (matches.length !== 1) throw new ConflictException('Identity conflict');
          const existing = matches[0];
          if (!existing.isActive) throw new ForbiddenException('User is inactive');
          if (
            existing.googleId !== profile.googleId &&
            existing.googleId !== `seed:${profile.email}`
          )
            throw new ConflictException('Identity conflict');
          const [updated] = await tx
            .update(users)
            .set({
              googleId: profile.googleId,
              name: profile.name,
              avatarUrl: profile.avatarUrl,
              lastLoginAt: now,
              updatedAt: now,
            })
            .where(
              and(
                eq(users.id, existing.id),
                eq(users.googleId, existing.googleId),
                eq(users.isActive, true),
              ),
            )
            .returning();
          if (!updated) throw new ConflictException('Identity conflict');

          return updated;
        });

        return publicUser(row);
      } catch (error) {
        if (error instanceof HttpException) throw error;
        if (['23505', '40P01'].includes(databaseCode(error) ?? '')) {
          if (attempt === 0) continue;
          throw new ConflictException('Identity conflict');
        }

        throw new ServiceUnavailableException('Service unavailable');
      }
    }

    throw new ConflictException('Identity conflict');
  }

  async login(user: AuthenticatedUser): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    return { accessToken: await this.jwt.signAsync({ sub: user.id, email: user.email }), user };
  }
}

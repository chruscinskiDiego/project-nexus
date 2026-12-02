import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { mcpAuthContextSchema } from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../../database/database.provider';
import { mcpTokens, users } from '../../database/schema';
import { hashMcpToken, mcpTokenPattern } from '../mcp-token.crypto';
import type { AuthRequest } from '../auth-request.types';
@Injectable()
export class McpTokenGuard implements CanActivate {
  private readonly logger = new Logger('McpTokenGuard');
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const header = request.headers.authorization;
    const duplicates = (request.rawHeaders ?? []).filter(
      (v, i) => i % 2 === 0 && v.toLowerCase() === 'authorization',
    ).length;
    const match = typeof header === 'string' ? /^Bearer ([^\s]+)$/i.exec(header) : null;
    if (duplicates > 1 || !match || !mcpTokenPattern.test(match[1]))
      throw new UnauthorizedException('Invalid MCP token');
    const tokenHash = hashMcpToken(match[1]);
    let row:
      | {
          userId: string;
          tokenId: string;
          allowedEnvironments: string[];
          permissions: string[];
          expiresAt: Date | null;
        }
      | undefined;
    try {
      [row] = await this.db
        .select({
          userId: mcpTokens.userId,
          tokenId: mcpTokens.id,
          allowedEnvironments: mcpTokens.allowedEnvironments,
          permissions: mcpTokens.permissions,
          expiresAt: mcpTokens.expiresAt,
        })
        .from(mcpTokens)
        .innerJoin(users, eq(mcpTokens.userId, users.id))
        .where(
          and(
            eq(mcpTokens.tokenHash, tokenHash),
            eq(mcpTokens.isActive, true),
            eq(users.isActive, true),
          ),
        )
        .limit(1);
    } catch {
      throw new ServiceUnavailableException('Service unavailable');
    }

    if (!row) throw new UnauthorizedException('Invalid or revoked MCP token');
    if (row.expiresAt !== null && row.expiresAt.getTime() <= Date.now())
      throw new UnauthorizedException('MCP token expired');
    const parsed = mcpAuthContextSchema.safeParse(row);
    if (!parsed.success) throw new UnauthorizedException('Invalid or revoked MCP token');
    request.mcpAuth = parsed.data;
    try {
      void this.db
        .update(mcpTokens)
        .set({ lastUsedAt: new Date() })
        .where(and(eq(mcpTokens.id, row.tokenId), eq(mcpTokens.userId, row.userId)))
        .execute()
        .catch(() => {
          this.logger.warn('Unable to update MCP token last use');
        });
    } catch {
      this.logger.warn('Unable to update MCP token last use');
    }

    return true;
  }
}

import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { ZodError } from 'zod';
import { DRIZZLE_DB, type DrizzleDb } from '../database/database.provider';
import { mcpTokens } from '../database/schema';
import { issueMcpToken, serializeTokenSummary, tokenSummaryColumns } from './mcp-token-issuance';
function fail(error: unknown): never {
  if (error instanceof HttpException) throw error;
  if (error instanceof ZodError) throw new BadRequestException('Invalid token input');
  throw new ServiceUnavailableException('Service unavailable');
}

@Injectable()
export class McpTokensService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}
  async create(userId: string, input: unknown) {
    try {
      return await issueMcpToken(this.db, userId, input);
    } catch (error) {
      return fail(error);
    }
  }

  async list(userId: string) {
    try {
      return (
        await this.db
          .select(tokenSummaryColumns)
          .from(mcpTokens)
          .where(eq(mcpTokens.userId, userId))
          .orderBy(desc(mcpTokens.createdAt))
      ).map(serializeTokenSummary);
    } catch (error) {
      return fail(error);
    }
  }

  async revoke(userId: string, id: string) {
    try {
      const [row] = await this.db
        .update(mcpTokens)
        .set({ isActive: false })
        .where(and(eq(mcpTokens.id, id), eq(mcpTokens.userId, userId)))
        .returning({ id: mcpTokens.id });
      if (!row) throw new NotFoundException('Token not found');

      return { id: row.id, revoked: true as const };
    } catch (error) {
      return fail(error);
    }
  }
}

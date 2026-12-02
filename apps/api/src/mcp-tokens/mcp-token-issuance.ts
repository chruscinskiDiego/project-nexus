import {
  normalizeMcpTokenInput,
  mcpPermissionSchema,
  type McpTokenSummary,
  type CreateMcpTokenResponse,
} from '@nexus/shared';
import { z } from 'zod';
import type { DrizzleDb } from '../database/database.provider';
import { mcpTokens } from '../database/schema';
import { generateMcpToken } from '../auth/mcp-token.crypto';
export type TokenDatabase = Pick<DrizzleDb, 'select' | 'insert' | 'update'>;
export const tokenSummaryColumns = {
  id: mcpTokens.id,
  name: mcpTokens.name,
  tokenPrefix: mcpTokens.tokenPrefix,
  allowedEnvironments: mcpTokens.allowedEnvironments,
  permissions: mcpTokens.permissions,
  isActive: mcpTokens.isActive,
  expiresAt: mcpTokens.expiresAt,
  lastUsedAt: mcpTokens.lastUsedAt,
  createdAt: mcpTokens.createdAt,
};
type SummaryRow = Omit<
  McpTokenSummary,
  'expiresAt' | 'lastUsedAt' | 'createdAt' | 'permissions'
> & { expiresAt: Date | null; lastUsedAt: Date | null; createdAt: Date; permissions: string[] };
export function serializeTokenSummary(row: SummaryRow): McpTokenSummary {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    allowedEnvironments: row.allowedEnvironments,
    permissions: z.array(mcpPermissionSchema).min(1).parse(row.permissions),
    isActive: row.isActive,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function issueMcpToken(
  db: TokenDatabase,
  userId: string,
  input: unknown,
): Promise<CreateMcpTokenResponse> {
  const parsed = normalizeMcpTokenInput(input);
  const { plainTextToken, tokenHash, tokenPrefix } = generateMcpToken();
  const [row] = await db
    .insert(mcpTokens)
    .values({
      userId,
      name: parsed.name,
      allowedEnvironments: parsed.allowedEnvironments,
      permissions: parsed.permissions,
      expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
      tokenHash,
      tokenPrefix,
    })
    .returning(tokenSummaryColumns);

  return { ...serializeTokenSummary(row), plainTextToken };
}

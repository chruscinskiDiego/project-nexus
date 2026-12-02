import { z } from 'zod';
import { MCP_PERMISSIONS } from '../constants';
export const mcpPermissionSchema = z.enum(MCP_PERMISSIONS);
export type McpPermission = z.infer<typeof mcpPermissionSchema>;
export const createMcpTokenSchema = z.object({
  name: z.string().trim().min(2).max(80),
  allowedEnvironments: z.array(z.string().trim().min(1)).min(1),
  permissions: z.array(mcpPermissionSchema).min(1).default(['read', 'write']),
  expiresAt: z.string().datetime().nullable().optional(),
});
export type CreateMcpTokenInput = z.infer<typeof createMcpTokenSchema>;
export interface McpTokenSummary {
  id: string;
  name: string;
  tokenPrefix: string;
  allowedEnvironments: string[];
  permissions: McpPermission[];
  isActive: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}
export interface CreateMcpTokenResponse extends McpTokenSummary {
  plainTextToken: string;
}
export interface McpAuthContext {
  userId: string;
  tokenId: string;
  allowedEnvironments: string[];
  permissions: McpPermission[];
}
export interface JwtUserPayload {
  sub: string;
  email: string;
}
export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  lastLoginAt: string | null;
}
export const jwtUserPayloadSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  exp: z.number().int().positive(),
});
export const mcpAuthContextSchema = z.object({
  userId: z.string().uuid(),
  tokenId: z.string().uuid(),
  allowedEnvironments: z
    .array(
      z
        .string()
        .min(1)
        .refine((s) => s === s.trim().toLowerCase()),
    )
    .min(1)
    .refine((a) => new Set(a).size === a.length),
  permissions: z.array(mcpPermissionSchema).min(1),
});
export function normalizeMcpTokenInput(input: unknown): CreateMcpTokenInput {
  const parsed = createMcpTokenSchema.parse(input);

  return {
    ...parsed,
    allowedEnvironments: [...new Set(parsed.allowedEnvironments.map((s) => s.toLowerCase()))],
  };
}

import { mcpAuthContextSchema, type McpAuthContext, type McpPermission } from '@nexus/shared';
import { McpToolError } from './mcp-tool.error';
export function authorizeMcp(
  ctx: McpAuthContext,
  permission: McpPermission,
  environment?: string,
): string[] {
  const parsed = mcpAuthContextSchema.safeParse(ctx);
  if (!parsed.success || !parsed.data.permissions.includes(permission))
    throw new McpToolError(
      'PERMISSION_DENIED',
      'authorization',
      `Token does not have '${permission}' permission`,
    );
  const canonical = environment?.trim().toLowerCase();
  if (canonical !== undefined && !parsed.data.allowedEnvironments.includes(canonical))
    throw new McpToolError(
      'ENVIRONMENT_NOT_ALLOWED',
      'authorization',
      'Environment is not allowed for this token',
    );

  return canonical === undefined ? [...parsed.data.allowedEnvironments] : [canonical];
}

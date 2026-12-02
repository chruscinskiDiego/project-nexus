import type { Request } from 'express';
import type { AuthenticatedUser, McpAuthContext } from '@nexus/shared';
export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  mcpAuth?: McpAuthContext;
  oauthMode?: 'json' | 'web';
  oauthNonce?: string;
}

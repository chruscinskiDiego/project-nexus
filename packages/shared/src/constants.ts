export const DOC_TYPES = [
  'daily-log',
  'architecture',
  'meeting',
  'snippet',
  'reference',
  'note',
] as const;
export const DOCUMENT_STATUSES = ['pending', 'indexed', 'failed'] as const;
export const LINK_TYPES = ['explicit', 'semantic', 'entity'] as const;
export const MCP_PERMISSIONS = ['read', 'write'] as const;

export type { DocType } from './schemas/note.schema';
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export type LinkType = (typeof LINK_TYPES)[number];
export type { McpPermission } from './schemas/mcp-token.schema';

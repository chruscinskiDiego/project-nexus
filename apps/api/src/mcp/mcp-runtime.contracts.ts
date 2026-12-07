import type {
  McpAuthContext,
  SearchMemoryInput,
  SearchMemoryResult,
  LogWorkInput,
  LogWorkResult,
  ListProjectsInput,
  ListProjectsResult,
} from '@nexus/shared';
export const MCP_TOOL_EXECUTOR = Symbol('MCP_TOOL_EXECUTOR');
export const MCP_AUDIT_WRITER = Symbol('MCP_AUDIT_WRITER');
export type CoreToolName = 'search_memory' | 'log_work' | 'list_projects';
export interface McpToolExecutor {
  searchMemory(ctx: McpAuthContext, input: SearchMemoryInput): Promise<SearchMemoryResult>;
  logWork(ctx: McpAuthContext, input: LogWorkInput): Promise<LogWorkResult>;
  listProjects(ctx: McpAuthContext, input: ListProjectsInput): Promise<ListProjectsResult>;
}
export interface McpInvocationOutcome {
  isError: boolean;
  resultCount: number;
}
export interface McpAuditWriter {
  recordInvocation(
    ctx: McpAuthContext,
    name: CoreToolName,
    rawArgs: unknown,
    outcome: McpInvocationOutcome,
    latencyMs: number,
  ): Promise<void>;
}

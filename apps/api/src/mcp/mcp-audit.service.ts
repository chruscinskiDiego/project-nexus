import { Inject, Injectable, Logger } from '@nestjs/common';
import type { McpAuthContext } from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../database/database.provider';
import { mcpAuditLogs } from '../database/schema';
import type { CoreToolName, McpAuditWriter, McpInvocationOutcome } from './mcp-runtime.contracts';
const stringFields: Record<CoreToolName, readonly string[]> = {
  search_memory: ['query', 'environment', 'project', 'docType'],
  log_work: ['summary', 'environment', 'project', 'date'],
  list_projects: ['environment'],
};
function safeText(value: string): string {
  return value
    .replace(/\bBearer\s+\S+/gi, '[REDACTED]')
    .replace(/nxs_live_[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/sk-[A-Za-z0-9_-]+/g, '[REDACTED]')
    .slice(0, 2000);
}

export function sanitizeMcpArguments(name: CoreToolName, raw: unknown): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  const fields = Object.getOwnPropertyDescriptors(raw);
  for (const key of stringFields[name]) {
    const descriptor = fields[key];
    if (descriptor && 'value' in descriptor && typeof descriptor.value === 'string')
      result[key] = safeText(descriptor.value);
  }

  if (name === 'search_memory')
    for (const key of ['limit', 'minSimilarity']) {
      const descriptor = fields[key];
      if (
        descriptor &&
        'value' in descriptor &&
        typeof descriptor.value === 'number' &&
        Number.isFinite(descriptor.value)
      )
        result[key] = descriptor.value;
    }

  if (
    name === 'log_work' &&
    fields.tags &&
    'value' in fields.tags &&
    Array.isArray(fields.tags.value)
  )
    result.tags = fields.tags.value
      .slice(0, 20)
      .filter((tag: unknown): tag is string => typeof tag === 'string')
      .map(safeText);

  return result;
}

@Injectable()
export class McpAuditService implements McpAuditWriter {
  private readonly logger = new Logger(McpAuditService.name);
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  async recordInvocation(
    ctx: McpAuthContext,
    name: CoreToolName,
    rawArgs: unknown,
    outcome: McpInvocationOutcome,
    latencyMs: number,
  ): Promise<void> {
    try {
      await this.db.insert(mcpAuditLogs).values({
        userId: ctx.userId,
        tokenId: ctx.tokenId,
        toolName: name,
        payload: {
          arguments: sanitizeMcpArguments(name, rawArgs),
          isError: outcome.isError,
          resultCount: outcome.resultCount,
        },
        latencyMs: Math.max(0, Math.round(latencyMs)),
      });
    } catch {
      this.logger.warn('Unable to record MCP audit');
    }
  }
}

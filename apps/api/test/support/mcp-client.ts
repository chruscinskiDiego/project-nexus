import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServerFactory } from '../../src/mcp/mcp-server.factory';
import type {
  McpToolExecutor,
  McpAuditWriter,
  CoreToolName,
} from '../../src/mcp/mcp-runtime.contracts';
import { mcpContext } from './mcp-fixtures';
export const emptyExecutor: McpToolExecutor = {
  searchMemory: async () => ({ count: 0, matches: [] }),
  listProjects: async (ctx) => ({
    allowedEnvironments: [...ctx.allowedEnvironments],
    projects: [],
  }),
  logWork: async () => {
    throw new Error('Test executor has no diary');
  },
};
export async function withToolClient(
  overrides: Partial<McpToolExecutor>,
  action: (fixture: {
    client: Client;
    audits: Parameters<McpAuditWriter['recordInvocation']>[];
    calls: CoreToolName[];
  }) => Promise<void>,
  auditFailure = false,
): Promise<void> {
  const audits: Parameters<McpAuditWriter['recordInvocation']>[] = [];
  const calls: CoreToolName[] = [];
  const target = { ...emptyExecutor, ...overrides };
  const executor: McpToolExecutor = {
    searchMemory: (ctx, input) => {
      calls.push('search_memory');

      return target.searchMemory(ctx, input);
    },
    listProjects: (ctx, input) => {
      calls.push('list_projects');

      return target.listProjects(ctx, input);
    },
    logWork: (ctx, input) => {
      calls.push('log_work');

      return target.logWork(ctx, input);
    },
  };
  const server = new McpServerFactory(executor, {
    recordInvocation: async (...args) => {
      audits.push(args);
      if (auditFailure) throw new Error('sensitive audit failure');
    },
  }).createServer(mcpContext);
  const client = new Client({ name: 'spec005-test', version: '1' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(st);
    await client.connect(ct);
    await action({ client, audits, calls });
  } finally {
    await client.close();
    await server.close();
  }
}

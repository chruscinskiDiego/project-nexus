import { Inject, Injectable, Logger } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  McpError,
  ErrorCode,
  type CallToolResult,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  mcpAuthContextSchema,
  searchMemoryInputSchema,
  searchMemoryResultSchema,
  logWorkInputSchema,
  logWorkResultSchema,
  listProjectsInputSchema,
  listProjectsResultSchema,
  type McpAuthContext,
} from '@nexus/shared';
import {
  MCP_AUDIT_WRITER,
  MCP_TOOL_EXECUTOR,
  type McpAuditWriter,
  type McpToolExecutor,
  type CoreToolName,
} from './mcp-runtime.contracts';
import { authorizeMcp } from './mcp-authorization';
import { invalidInput, McpToolError } from './mcp-tool.error';
const definitions = {
  search_memory: {
    description:
      'Busca memória semântica de notas, arquitetura, reuniões e registros diários. Use list_projects para descobrir filtros exatos.',
    inputSchema: searchMemoryInputSchema,
    outputSchema: searchMemoryResultSchema,
  },
  log_work: {
    description:
      'Registra trabalho no diário autorizado e indexa imediatamente. O projeto identifica a entrada, não reclassifica o diário. Repetir a chamada cria outra entrada; falha de indexação exige reindexar a nota salva.',
    inputSchema: logWorkInputSchema,
    outputSchema: logWorkResultSchema,
  },
  list_projects: {
    description:
      'Lista ambientes autorizados e projetos indexados, com quantidade de documentos e última atualização.',
    inputSchema: listProjectsInputSchema,
    outputSchema: listProjectsResultSchema,
  },
};
@Injectable()
export class McpServerFactory {
  private readonly logger = new Logger(McpServerFactory.name);
  private readonly invocations = new WeakMap<McpServer, Set<Promise<CallToolResult>>>();
  constructor(
    @Inject(MCP_TOOL_EXECUTOR) private readonly tools: McpToolExecutor,
    @Inject(MCP_AUDIT_WRITER) private readonly audit: McpAuditWriter,
  ) {}

  createTransport(): StreamableHTTPServerTransport {
    return new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
  }

  createServer(context: McpAuthContext): McpServer {
    const ctx = mcpAuthContextSchema.parse(context);
    Object.freeze(ctx.allowedEnvironments);
    Object.freeze(ctx.permissions);
    Object.freeze(ctx);
    const server = new McpServer({ name: 'nexus', version: '0.1.0' });
    const pending = new Set<Promise<CallToolResult>>();
    this.invocations.set(server, pending);
    const invoke = (name: CoreToolName, raw: unknown) => {
      const operation = this.invoke(ctx, name, raw);
      pending.add(operation);
      void operation.then(
        () => pending.delete(operation),
        () => pending.delete(operation),
      );

      return operation;
    };

    server.registerTool('search_memory', definitions.search_memory, (args) =>
      invoke('search_memory', args),
    );
    server.registerTool('log_work', definitions.log_work, (args) => invoke('log_work', args));
    server.registerTool('list_projects', definitions.list_projects, (args) =>
      invoke('list_projects', args),
    );
    server.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      if (
        request.params.task !== undefined ||
        request.params._meta?.['io.modelcontextprotocol/related-task'] !== undefined
      )
        throw new McpError(ErrorCode.InvalidParams, 'Task execution is not supported');
      const name = request.params.name;
      if (name !== 'search_memory' && name !== 'log_work' && name !== 'list_projects')
        throw new McpError(ErrorCode.InvalidParams, 'Unknown tool');

      return invoke(name, request.params.arguments ?? {});
    });

    return server;
  }

  async waitForInvocations(server: McpServer): Promise<void> {
    const pending = this.invocations.get(server);
    while (pending?.size) await Promise.allSettled([...pending]);
  }

  private async invoke(
    ctx: McpAuthContext,
    name: CoreToolName,
    raw: unknown,
  ): Promise<CallToolResult> {
    const start = performance.now();
    const outcome = { isError: true, resultCount: 0 };
    const run = async <I extends { environment?: string }, O extends Record<string, unknown>>(
      inputSchema: z.ZodType<I>,
      outputSchema: z.ZodType<O>,
      execute: (input: I) => Promise<O>,
      count: (output: O) => number,
    ): Promise<CallToolResult> => {
      const parsed = inputSchema.safeParse(raw);
      if (!parsed.success) throw invalidInput();
      authorizeMcp(ctx, name === 'log_work' ? 'write' : 'read', parsed.data.environment);
      const output = outputSchema.safeParse(await execute(parsed.data));
      if (!output.success)
        throw new McpToolError('INTERNAL_ERROR', 'output', 'Invalid tool output');
      outcome.resultCount = count(output.data);
      outcome.isError = false;

      return {
        isError: false,
        content: [{ type: 'text', text: JSON.stringify(output.data, null, 2) }],
        structuredContent: output.data,
      };
    };

    try {
      switch (name) {
        case 'search_memory':
          return await run(
            searchMemoryInputSchema,
            searchMemoryResultSchema,
            (input) => this.tools.searchMemory(ctx, input),
            (output) => output.count,
          );
        case 'log_work':
          return await run(
            logWorkInputSchema,
            logWorkResultSchema,
            (input) => this.tools.logWork(ctx, input),
            () => 1,
          );
        case 'list_projects':
          return await run(
            listProjectsInputSchema,
            listProjectsResultSchema,
            (input) => this.tools.listProjects(ctx, input),
            (output) => output.projects.length,
          );
        default:
          throw new McpToolError('INTERNAL_ERROR', 'internal', 'Unknown executor');
      }
    } catch (error) {
      const failure =
        error instanceof McpToolError
          ? error
          : new McpToolError('INTERNAL_ERROR', 'internal', 'Tool execution failed');

      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify(failure.payload, null, 2) }],
      };
    } finally {
      try {
        await this.audit.recordInvocation(
          ctx,
          name,
          raw,
          outcome,
          Math.max(0, Math.round(performance.now() - start)),
        );
      } catch {
        this.logger.warn('Unable to record MCP audit');
      }
    }
  }
}

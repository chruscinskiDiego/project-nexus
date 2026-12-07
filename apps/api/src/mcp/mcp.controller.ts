import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { McpAuthContext } from '@nexus/shared';
import { McpTokenGuard } from '../auth/guards/mcp-token.guard';
import { McpContext } from '../auth/decorators/mcp-context.decorator';
import { McpServerFactory } from './mcp-server.factory';
import { assertMcpHttpPolicy } from './mcp-http-policy';
@Controller('mcp')
@UseGuards(McpTokenGuard)
export class McpController {
  constructor(
    private readonly factory: McpServerFactory,
    private readonly config: ConfigService,
  ) {}

  private policy(req: Request): void {
    assertMcpHttpPolicy(
      req,
      this.config.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      this.config.get<string>('WEB_APP_URL'),
    );
  }

  @Post()
  async post(
    @Req() req: Request,
    @Res() res: Response,
    @McpContext() ctx: McpAuthContext,
  ): Promise<void> {
    this.policy(req);
    if (Array.isArray(req.body)) throw new BadRequestException('MCP batches are not supported');
    const server = this.factory.createServer(ctx);
    const transport = this.factory.createTransport();
    let cleanupPromise: Promise<void> | undefined;
    const cleanup = () =>
      (cleanupPromise ??= (async () => {
        await this.factory.waitForInvocations(server);
        try {
          await server.close();
        } finally {
          await transport.close();
        }
      })().catch(() => {}));
    res.once('finish', () => {
      void cleanup();
    });
    res.once('close', () => {
      void cleanup();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent && !res.destroyed)
        res.status(500).json({ statusCode: 500, message: 'MCP transport unavailable' });
    } finally {
      await cleanup();
    }
  }

  @Get()
  get(@Req() req: Request, @Res() res: Response): void {
    this.unsupported(req, res);
  }

  @Delete()
  delete(@Req() req: Request, @Res() res: Response): void {
    this.unsupported(req, res);
  }

  private unsupported(req: Request, res: Response): void {
    this.policy(req);
    res.setHeader('Allow', 'POST');
    res.status(405).end();
  }
}

import { Controller, Get, UseGuards } from '@nestjs/common';
import type { McpAuthContext } from '@nexus/shared';
import { McpContext } from '../auth/decorators/mcp-context.decorator';
import { McpTokenGuard } from '../auth/guards/mcp-token.guard';
@Controller('mcp')
export class McpWhoamiController {
  @Get('whoami')
  @UseGuards(McpTokenGuard)
  whoami(@McpContext() context: McpAuthContext): McpAuthContext {
    return {
      userId: context.userId,
      tokenId: context.tokenId,
      allowedEnvironments: context.allowedEnvironments,
      permissions: context.permissions,
    };
  }
}

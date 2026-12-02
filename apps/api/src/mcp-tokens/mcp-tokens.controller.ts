import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { createMcpTokenSchema, type AuthenticatedUser } from '@nexus/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { McpTokensService } from './mcp-tokens.service';
@Controller('mcp-tokens')
@UseGuards(JwtAuthGuard)
export class McpTokensController {
  constructor(private readonly tokens: McpTokensService) {}
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() input: unknown) {
    const parsed = createMcpTokenSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid token input');

    return this.tokens.create(user.id, parsed.data);
  }

  @Get() list(@CurrentUser() user: AuthenticatedUser) {
    return this.tokens.list(user.id);
  }

  @Delete(':id') revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.tokens.revoke(user.id, id);
  }
}

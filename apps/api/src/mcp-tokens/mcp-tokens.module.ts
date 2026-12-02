import { McpWhoamiController } from './mcp-whoami.controller';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { McpTokensService } from './mcp-tokens.service';
import { McpTokensController } from './mcp-tokens.controller';
@Module({
  imports: [AuthModule],
  providers: [McpTokensService],
  controllers: [McpTokensController, McpWhoamiController],
})
export class McpTokensModule {}

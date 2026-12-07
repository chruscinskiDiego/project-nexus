import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorageModule } from '../storage/storage.module';
import { AiModule } from '../ai/ai.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { McpController } from './mcp.controller';
import { McpServerFactory } from './mcp-server.factory';
import { McpToolsService } from './mcp-tools.service';
import { McpAuditService } from './mcp-audit.service';
import { McpDailyLockService, dailyLockPoolProvider } from './mcp-daily-lock.service';
import { MCP_TOOL_EXECUTOR, MCP_AUDIT_WRITER } from './mcp-runtime.contracts';
@Module({
  imports: [AuthModule, StorageModule, AiModule, IngestionModule],
  controllers: [McpController],
  providers: [
    McpServerFactory,
    McpToolsService,
    McpAuditService,
    McpDailyLockService,
    dailyLockPoolProvider,
    { provide: MCP_TOOL_EXECUTOR, useExisting: McpToolsService },
    { provide: MCP_AUDIT_WRITER, useExisting: McpAuditService },
  ],
  exports: [McpToolsService, McpAuditService],
})
export class McpModule {}

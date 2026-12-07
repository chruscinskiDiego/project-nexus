import { McpModule } from './mcp/mcp.module';
import { IngestionModule } from './ingestion/ingestion.module';
import { StorageModule } from './storage/storage.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { rootEnvPath, validateEnvironment } from './config/env.schema';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';

import { AuthModule } from './auth/auth.module';
import { McpTokensModule } from './mcp-tokens/mcp-tokens.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: rootEnvPath,
      validate: validateEnvironment,
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    McpTokensModule,
    StorageModule,
    IngestionModule,
    McpModule,
  ],
})
export class AppModule {}

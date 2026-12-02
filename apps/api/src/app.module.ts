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
  ],
})
export class AppModule {}

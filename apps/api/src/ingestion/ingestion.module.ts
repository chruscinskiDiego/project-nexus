import { IngestionController } from './ingestion.controller';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { StorageModule } from '../storage/storage.module';
import { IngestionService } from './ingestion.service';
import { MarkdownChunkerService } from './markdown-chunker.service';
@Module({
  controllers: [IngestionController],
  imports: [AiModule, AuthModule, StorageModule],
  providers: [
    IngestionService,
    {
      provide: MarkdownChunkerService,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new MarkdownChunkerService(config.getOrThrow<number>('INGESTION_MAX_CHUNK_TOKENS')),
    },
  ],
  exports: [IngestionService],
})
export class IngestionModule {}

import { AuthModule } from '../auth/auth.module';
import { StorageController } from './storage.controller';
import { NoteParserService } from './note-parser.service';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { R2StorageService } from './r2-storage.service';
import { r2ClientProvider, r2PresignerProvider } from './storage-client.provider';

@Module({
  imports: [AuthModule],
  controllers: [StorageController],
  providers: [
    r2ClientProvider,
    r2PresignerProvider,
    R2StorageService,
    {
      provide: NoteParserService,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new NoteParserService(config.get<string>('R2_VAULT_ROOT') ?? ''),
    },
  ],
  exports: [R2StorageService, NoteParserService],
})
export class StorageModule {}

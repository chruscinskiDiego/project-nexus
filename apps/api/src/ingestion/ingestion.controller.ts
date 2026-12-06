import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { syncFileRequestSchema, syncAllRequestSchema, type AuthenticatedUser } from '@nexus/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IngestionService, IngestionUnavailableException } from './ingestion.service';
@Controller('ingestion')
@UseGuards(JwtAuthGuard)
export class IngestionController {
  constructor(private readonly ingestion: IngestionService) {}
  @Post('sync-file')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async syncFile(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const parsed = syncFileRequestSchema.safeParse(body);
    if (!parsed.success) throw this.invalid();

    return this.run(() =>
      this.ingestion.ingestFile(user.id, parsed.data.relativePath, parsed.data.force),
    );
  }

  @Post('sync-all')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async syncAll(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const parsed = syncAllRequestSchema.safeParse(body);
    if (!parsed.success) throw this.invalid();

    return this.run(() =>
      this.ingestion.syncAllForUser(user.id, parsed.data.prefix, parsed.data.force),
    );
  }

  @Get('documents')
  @Header('Cache-Control', 'no-store')
  async documents(@CurrentUser() user: AuthenticatedUser) {
    return this.run(() => this.ingestion.listDocumentsForUser(user.id));
  }

  private invalid() {
    return new BadRequestException({
      statusCode: 400,
      code: 'INVALID_INGESTION_INPUT',
      message: 'Invalid ingestion input',
    });
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new IngestionUnavailableException();
    }
  }
}

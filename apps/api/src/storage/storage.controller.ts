import { BadRequestException, Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import type { AuthenticatedUser } from '@nexus/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { R2StorageService } from './r2-storage.service';

@Controller('storage')
@UseGuards(JwtAuthGuard)
export class StorageController {
  constructor(private readonly storage: R2StorageService) {}

  @Get('objects')
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: Record<string, unknown>) {
    if (
      (query.prefix !== undefined && typeof query.prefix !== 'string') ||
      Object.keys(query).some((key) => key.startsWith('prefix['))
    )
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_STORAGE_KEY',
        message: 'Invalid storage prefix',
      });

    return this.storage.listObjects(user.id, query.prefix as string | undefined);
  }
}

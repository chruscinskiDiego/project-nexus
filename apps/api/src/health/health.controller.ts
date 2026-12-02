import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';
import type { HealthResponse } from '@nexus/shared';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async getHealth(): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.status === 'error') throw new ServiceUnavailableException(result);

    return result;
  }
}

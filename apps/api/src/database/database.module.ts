import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { databaseProvider, DRIZZLE_DB, PG_POOL, poolProvider } from './database.provider';

@Global()
@Module({ providers: [poolProvider, databaseProvider], exports: [DRIZZLE_DB] })
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  HEALTH_FAILURES,
  HealthResponseSchema,
  isSupportedPgvectorVersion,
  type HealthResponse,
} from '@nexus/shared';
import { DRIZZLE_DB, type DrizzleDb } from '../database/database.provider';

@Injectable()
export class HealthService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  async check(): Promise<HealthResponse> {
    try {
      await this.db.execute(sql`SELECT 1`);
      const result = await this.db.execute<{ extversion: string }>(
        sql`SELECT extversion FROM pg_extension WHERE extname = 'vector'`,
      );
      if (result.rows.length === 0) return HEALTH_FAILURES.PGVECTOR_MISSING;
      const version = result.rows[0].extversion;
      if (!isSupportedPgvectorVersion(version)) {
        return HealthResponseSchema.parse({
          status: 'error',
          database: 'connected',
          pgvectorVersion: version,
          reason: 'PGVECTOR_UNSUPPORTED',
          message: 'pgvector version is unsupported',
        });
      }

      return HealthResponseSchema.parse({
        status: 'ok',
        database: 'connected',
        pgvectorVersion: version,
      });
    } catch {
      return HEALTH_FAILURES.DATABASE_UNAVAILABLE;
    }
  }
}

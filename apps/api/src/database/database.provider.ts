import { Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export const PG_POOL = Symbol('PG_POOL');
export const DRIZZLE_DB = Symbol('DRIZZLE_DB');
export type DrizzleDb = NodePgDatabase<typeof schema>;

export function createDatabasePool(connectionString: string): Pool {
  const pool = new Pool({
    connectionString,
    application_name: 'nexus-api',
    max: 10,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    statement_timeout: 2000,
  });
  const logger = new Logger('DatabaseModule');
  pool.on('error', () => logger.warn('Database pool connection lost'));

  return pool;
}

export const poolProvider: Provider<Pool> = {
  provide: PG_POOL,
  inject: [ConfigService],
  useFactory: (config: ConfigService) =>
    createDatabasePool(config.getOrThrow<string>('DATABASE_URL')),
};
export const databaseProvider: Provider<DrizzleDb> = {
  provide: DRIZZLE_DB,
  inject: [PG_POOL],
  useFactory: (pool: Pool) => drizzle(pool, { schema }),
};

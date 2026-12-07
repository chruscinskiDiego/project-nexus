import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type Provider,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { splitUserKey, validateUserId } from '../storage/storage-key';
import { McpToolError } from './mcp-tool.error';
export const MCP_DAILY_LOCK_POOL = Symbol('MCP_DAILY_LOCK_POOL');
export function createDailyLockPool(connectionString: string): Pool {
  const pool = new Pool({
    connectionString,
    application_name: 'nexus-mcp-daily-locks',
    max: 2,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    statement_timeout: 2000,
  });
  const logger = new Logger('McpDailyLockPool');
  pool.on('error', () => logger.warn('Daily lock pool connection lost'));

  return pool;
}

export const dailyLockPoolProvider: Provider<Pool> = {
  provide: MCP_DAILY_LOCK_POOL,
  inject: [ConfigService],
  useFactory: (config: ConfigService) =>
    createDailyLockPool(config.getOrThrow<string>('DATABASE_URL')),
};
@Injectable()
export class McpDailyLockService implements OnApplicationShutdown {
  private readonly logger = new Logger(McpDailyLockService.name);
  constructor(@Inject(MCP_DAILY_LOCK_POOL) private readonly pool: Pool) {}

  async withDailyLock<T>(
    userId: string,
    r2Key: string,
    operation: (assertHeld: () => void) => Promise<T>,
  ): Promise<T> {
    validateUserId(userId);
    if (splitUserKey(r2Key).userId !== userId)
      throw new McpToolError('INVALID_INPUT', 'validation', 'Invalid daily key');
    const key = 'nexus:mcp:daily:' + r2Key;
    let client;
    try {
      client = await this.pool.connect();
    } catch {
      throw new McpToolError('DAILY_LOG_BUSY', 'lock', 'Daily log is busy', {
        retryable: true,
        saved: false,
        indexed: false,
      });
    }

    let acquired = false,
      lost = false,
      destroy = false;
    const lose = () => {
      lost = true;
    };

    client.on('error', lose);
    client.on('end', lose);
    const assertHeld = () => {
      if (lost) throw new McpToolError('DAILY_LOCK_LOST', 'lock', 'Daily lock was lost');
    };

    try {
      let result;
      try {
        result = await client.query<{ locked: boolean }>(
          'SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked',
          [key],
        );
      } catch {
        destroy = true;
        throw new McpToolError('DAILY_LOCK_LOST', 'lock', 'Daily lock was lost', {
          saved: false,
          indexed: false,
        });
      }

      acquired = result.rows[0]?.locked === true;
      if (!acquired)
        throw new McpToolError('DAILY_LOG_BUSY', 'lock', 'Daily log is busy', {
          retryable: true,
          saved: false,
          indexed: false,
        });
      assertHeld();
      const output = await operation(assertHeld);
      assertHeld();

      return output;
    } finally {
      if (acquired && !lost) {
        try {
          const result = await client.query<{ unlocked: boolean }>(
            'SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked',
            [key],
          );
          if (result.rows[0]?.unlocked !== true) {
            destroy = true;
            this.logger.warn('Unable to confirm daily lock release');
          }
        } catch {
          destroy = true;
          this.logger.warn('Unable to release daily lock');
        }
      }

      client.removeListener('error', lose);
      client.removeListener('end', lose);
      client.release(destroy || lost);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

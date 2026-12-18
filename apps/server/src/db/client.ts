import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { DbConfig } from '../config/env.js';
import { logger } from '../observability/logger.js';
import * as schema from './schema.js';

export function createPool(config: DbConfig): pg.Pool {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl
      ? config.databaseSslCa
        ? { ca: config.databaseSslCa, rejectUnauthorized: true }
        : true
      : undefined,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    query_timeout: 15_000,
    statement_timeout: 15_000,
  });
  // An idle client erroring (DB restart/failover) is re-emitted by the pool; without a listener
  // it would be an uncaught exception that kills the process.
  pool.on('error', (err) => {
    logger.error('pg_pool_error', { message: err.message });
  });
  return pool;
}

export function createDb(pool: pg.Pool) {
  return drizzle(pool, { schema });
}

export type Db = ReturnType<typeof createDb>;

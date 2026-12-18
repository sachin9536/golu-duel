import pg from 'pg';
import { createDb, type Db } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://golu:golu_local_dev_only@127.0.0.1:5432/golu_duel_test';

export interface TestDb {
  pool: pg.Pool;
  db: Db;
  truncateAll: () => Promise<void>;
  close: () => Promise<void>;
}

/** Drops and recreates the public + drizzle schemas, then applies migrations. Call once per file. */
export async function setupTestDb(): Promise<TestDb> {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 5 });
  await pool.query('drop schema if exists public cascade');
  await pool.query('drop schema if exists drizzle cascade');
  await pool.query('create schema public');
  await runMigrations(pool);
  return {
    pool,
    db: createDb(pool),
    truncateAll: async () => {
      await pool.query(
        'truncate table match_events, match_rounds, match_players, matches, player_taunts, player_profiles, session, users cascade',
      );
    },
    close: () => pool.end(),
  };
}

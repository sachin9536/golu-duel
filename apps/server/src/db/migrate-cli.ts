import { loadDbConfig } from '../config/env.js';
import { createPool } from './client.js';
import { runMigrations } from './migrate.js';

const pool = createPool(loadDbConfig());
try {
  console.info('Applying database migrations...');
  await runMigrations(pool);
  console.info('Migrations are up to date.');
} catch (err) {
  console.error('Migration failed:', err instanceof Error ? err.message : 'unknown error');
  process.exitCode = 1;
} finally {
  await pool.end();
}

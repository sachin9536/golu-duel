import { loadDbConfig } from '../config/env.js';
import { createPool } from './client.js';
import { describeError } from './describe-error.js';
import { runMigrations } from './migrate.js';

const pool = createPool(loadDbConfig());
try {
  console.info('Applying database migrations...');
  await runMigrations(pool);
  console.info('Migrations are up to date.');
} catch (err) {
  console.error('Migration failed:', describeError(err));
  process.exitCode = 1;
} finally {
  await pool.end();
}

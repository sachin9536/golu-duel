import { loadDbConfig } from '../config/env.js';
import { createPool } from './client.js';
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

/**
 * Drizzle wraps driver errors ("Failed query: ...") and hides the real reason in `cause`. Print the
 * message and code of each link in the chain. Driver messages (SSL, auth, DNS) never contain the
 * connection string or password.
 */
function describeError(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = (current as { code?: unknown }).code;
    const message = current.message.split('\n')[0] ?? '';
    parts.push(typeof code === 'string' ? `${message} [${code}]` : message);
    current = current.cause;
  }
  return parts.length > 0 ? parts.join(' <- caused by: ') : 'unknown error';
}

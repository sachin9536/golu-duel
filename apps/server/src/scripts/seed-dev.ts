/**
 * LOCAL DEVELOPMENT ONLY: seeds the two player accounts with deliberately weak, well-known
 * credentials (123/123 and abc/abc) for quick local play. Refuses to run in production or against
 * any non-local database. Re-running resets both slots to these credentials.
 * For real/deployed use, provision accounts with `npm run accounts -- provision`.
 */
import { provisionAccount } from '../auth/accounts.js';
import { loadDbConfig } from '../config/env.js';
import { createDb, createPool } from '../db/client.js';
import { devSeedRefusal } from './seed-dev-guard.js';

const DEV_ACCOUNTS = [
  { slot: 1, username: '123', displayName: 'Player 123', password: '123' },
  { slot: 2, username: 'abc', displayName: 'Player abc', password: 'abc' },
] as const;

const refusal = devSeedRefusal(process.env);
if (refusal !== null) {
  console.error(`Refusing to seed weak dev accounts: ${refusal}.`);
  process.exit(1);
}

const pool = createPool(loadDbConfig());
try {
  const db = createDb(pool);
  for (const account of DEV_ACCOUNTS) {
    await provisionAccount(db, { ...account, replaceExisting: true, allowWeakPassword: true });
    console.info(`Seeded slot ${account.slot}: username "${account.username}" (local dev only)`);
  }
  console.warn('These credentials are weak and public. Never use them on a deployed server.');
} catch (err) {
  console.error('Seeding failed:', err instanceof Error ? err.message : 'unknown error');
  process.exitCode = 1;
} finally {
  await pool.end();
}

// Test-only launcher used by Playwright's webServer. It (1) refuses to touch any database whose
// name does not end in "_test", (2) resets the schema, (3) runs migrations, (4) provisions the
// two accounts with runtime-generated passwords handed over via env, then (5) boots the
// production server from the build output in this same process.
import pg from 'pg';

const url = process.env.DATABASE_URL ?? '';
const dbName = new URL(url).pathname.replace(/^\//, '');
if (!dbName.endsWith('_test')) {
  console.error(`e2e refuses to run against database "${dbName}" (must end with _test)`);
  process.exit(1);
}
const need = ['E2E_USER1', 'E2E_PASS1', 'E2E_USER2', 'E2E_PASS2', 'SESSION_SECRET'];
for (const k of need) {
  if (!process.env[k]) {
    console.error(`missing ${k}`);
    process.exit(1);
  }
}

const { createDb } = await import('../apps/server/dist/db/client.js');
const { runMigrations } = await import('../apps/server/dist/db/migrate.js');
const { provisionAccount } = await import('../apps/server/dist/auth/accounts.js');

const pool = new pg.Pool({ connectionString: url, max: 2 });
await pool.query('drop schema if exists public cascade');
await pool.query('drop schema if exists drizzle cascade');
await pool.query('create schema public');
await runMigrations(pool);
const db = createDb(pool);
await provisionAccount(db, {
  slot: 1,
  username: process.env.E2E_USER1,
  displayName: 'Asha',
  password: process.env.E2E_PASS1,
});
await provisionAccount(db, {
  slot: 2,
  username: process.env.E2E_USER2,
  displayName: 'Ravi',
  password: process.env.E2E_PASS2,
});
await pool.end();

await import('../apps/server/dist/server.js');

import { createApp, type CreatedApp } from '../../src/app.js';
import { provisionAccount } from '../../src/auth/accounts.js';
import { loadConfig, type AppConfig } from '../../src/config/env.js';
import type { RateLimitOptions } from '../../src/auth/routes.js';
import type { TestDb } from './db.js';

export const TEST_ORIGIN = 'http://localhost:5273';
export const TEST_SESSION_SECRET = 'test-only-session-secret-0123456789abcdef';
export const PASSWORD_ONE = 'correct horse battery 1';
export const PASSWORD_TWO = 'correct horse battery 2';

export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    SESSION_SECRET: TEST_SESSION_SECRET,
    APP_ORIGIN: TEST_ORIGIN,
    COOKIE_SECURE: 'false',
    ...overrides,
  });
}

export function buildTestApp(
  t: TestDb,
  opts: { config?: AppConfig; loginRateLimit?: RateLimitOptions } = {},
): CreatedApp {
  return createApp({
    config: opts.config ?? testConfig(),
    pool: t.pool,
    db: t.db,
    loginRateLimit: opts.loginRateLimit ?? { max: 1000, windowMs: 60_000 },
  });
}

export async function provisionBoth(t: TestDb): Promise<void> {
  await provisionAccount(t.db, {
    slot: 1,
    username: 'Alice',
    displayName: 'Alice A',
    password: PASSWORD_ONE,
  });
  await provisionAccount(t.db, {
    slot: 2,
    username: 'bob_2',
    displayName: 'Bob B',
    password: PASSWORD_TWO,
  });
}

import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3199;
const ORIGIN = `http://127.0.0.1:${PORT}`;

// Never the dev database. serve.mjs additionally refuses any database not named *_test.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://golu:golu_local_dev_only@127.0.0.1:5432/golu_duel_test';

// Test-only credentials are generated at runtime and shared with workers through the process
// environment (workers inherit the env that existed when the main process loaded this file).
const secret = (): string => randomBytes(18).toString('base64url');
process.env.E2E_USER1 ??= 'e2e_asha';
process.env.E2E_USER2 ??= 'e2e_ravi';
process.env.E2E_PASS1 ??= secret();
process.env.E2E_PASS2 ??= secret();
process.env.E2E_SESSION_SECRET ??= randomBytes(32).toString('hex');
process.env.E2E_BASE_URL = ORIGIN;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results/artifacts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: ORIGIN,
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `${ORIGIN}/api/health`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: 'production',
      PORT: String(PORT),
      DATABASE_URL: TEST_DATABASE_URL,
      SESSION_SECRET: process.env.E2E_SESSION_SECRET,
      APP_ORIGIN: `${ORIGIN},http://localhost:${PORT}`,
      COOKIE_SECURE: 'false',
      E2E_USER1: process.env.E2E_USER1,
      E2E_USER2: process.env.E2E_USER2,
      E2E_PASS1: process.env.E2E_PASS1,
      E2E_PASS2: process.env.E2E_PASS2,
    },
  },
});

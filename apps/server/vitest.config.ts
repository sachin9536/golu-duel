import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@golu/source'] },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Integration tests share one disposable PostgreSQL database; run files serially.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@golu/source'] },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});

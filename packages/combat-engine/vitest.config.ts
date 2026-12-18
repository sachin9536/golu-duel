import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    conditions: ['@golu/source'],
    // Always test the TypeScript source, never a stale dist build.
    alias: { '@golu/combat-engine': fileURLToPath(new URL('./src/index.ts', import.meta.url)) },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});

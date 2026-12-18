import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The dev server proxies API and Socket.IO traffic to the Node server so the browser sees a
// single origin (same as production). WEB_PORT / SERVER_PORT can be overridden locally.
const webPort = Number(process.env.WEB_PORT ?? 5273);
const serverTarget = `http://127.0.0.1:${process.env.PORT ?? 3000}`;

export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ['@golu/source'] },
  // Only variables prefixed with VITE_PUBLIC_ may ever reach the browser bundle.
  envPrefix: 'VITE_PUBLIC_',
  server: {
    port: webPort,
    strictPort: true,
    proxy: {
      '/api': { target: serverTarget, changeOrigin: false },
      '/health': { target: serverTarget, changeOrigin: false },
      '/socket.io': { target: serverTarget, ws: true, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
  },
});

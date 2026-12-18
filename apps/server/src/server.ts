import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createRealtime } from './realtime/index.js';
import { createDb, createPool } from './db/client.js';
import { logger } from './observability/logger.js';

const config = loadConfig();
const pool = createPool(config);
const db = createDb(pool);
const { app, sessionMiddleware, originGuard, authEvents } = createApp({ config, pool, db });
const httpServer = createServer(app);
const realtime = createRealtime(httpServer, {
  config,
  db,
  sessionMiddleware,
  originGuard,
  authEvents,
});

httpServer.listen(config.port, () => {
  logger.info('server_listening', { port: config.port, env: config.nodeEnv });
});

let shuttingDown = false;
function shutdown(signal: string, exitCode = 0): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutdown', { signal });
  void realtime
    .close()
    .then(() => pool.end())
    .then(() => {
      process.exit(exitCode);
    })
    .catch(() => {
      process.exit(1);
    });
  setTimeout(() => process.exit(exitCode || 1), 10_000).unref();
}
// Fail closed: log, drain, exit non-zero so the platform restarts a clean process (never keep
// running in an unknown state).
process.on('uncaughtException', (err) => {
  logger.error('uncaught_exception', { message: err.message });
  shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (reason) => {
  logger.error('unhandled_rejection', {
    message: reason instanceof Error ? reason.message : 'unknown',
  });
  shutdown('unhandledRejection', 1);
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});

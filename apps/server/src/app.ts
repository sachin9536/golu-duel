import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import express from 'express';
import helmet from 'helmet';
import type pg from 'pg';
import { createRequireAuth } from './auth/currentUser.js';
import { AuthEvents } from './auth/events.js';
import { createOriginGuard, requireJsonBody, type OriginGuard } from './auth/origin.js';
import { createAuthRouter, createProfileRouter, type RateLimitOptions } from './auth/routes.js';
import { createSessionMiddleware } from './auth/session.js';
import type { AppConfig } from './config/env.js';
import type { Db } from './db/client.js';
import { createHistoryRouter, createStatsRouter } from './http/history.js';
import { createTauntsRouter } from './http/taunts.js';
import { MatchService } from './matches/service.js';
import { logger } from './observability/logger.js';

export interface AppDeps {
  config: AppConfig;
  pool: pg.Pool;
  db: Db;
  sessionMiddleware?: RequestHandler;
  loginRateLimit?: RateLimitOptions;
  /** Per-user write limit for /api/taunts (default 20 per minute). */
  tauntWriteLimit?: RateLimitOptions;
  /** Receives logout events (the realtime layer subscribes to disconnect sockets). */
  authEvents?: AuthEvents;
  /** Override the built web app directory (defaults to apps/web/dist). */
  webDistDir?: string;
}

export interface CreatedApp {
  app: express.Express;
  sessionMiddleware: RequestHandler;
  originGuard: OriginGuard;
  authEvents: AuthEvents;
}

function toWsOrigin(origin: string): string {
  return origin.replace(/^http/, 'ws');
}

export function createApp(deps: AppDeps): CreatedApp {
  const { config, pool, db } = deps;
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  const isProd = config.nodeEnv === 'production';
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", ...config.allowedOrigins.map(toWsOrigin)],
          mediaSrc: ["'self'", 'blob:', 'data:'],
          workerSrc: ["'self'", 'blob:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
        },
      },
      strictTransportSecurity: isProd,
    }),
  );

  const health: RequestHandler = (_req, res) => {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'error'>((resolve) => {
      timer = setTimeout(() => {
        resolve('error');
      }, 2_000);
    });
    Promise.race([
      pool.query('select 1').then(
        () => 'ok' as const,
        () => 'error' as const,
      ),
      timeout,
    ])
      .then((dbStatus) => {
        clearTimeout(timer);
        // 503 on a DB failure so platform probes stop routing to a broken instance.
        res
          .status(dbStatus === 'ok' ? 200 : 503)
          .json({ status: dbStatus === 'ok' ? 'ok' : 'degraded', db: dbStatus });
      })
      .catch(() => {
        res.status(500).json({ status: 'error' });
      });
  };
  app.get('/health', health);
  app.get('/api/health', health);

  const sessionMiddleware = deps.sessionMiddleware ?? createSessionMiddleware(config, pool);
  const originGuard = createOriginGuard(config.allowedOrigins);
  const requireAuth = createRequireAuth(db);

  app.use(
    '/api',
    originGuard.middleware,
    requireJsonBody,
    express.json({ limit: '16kb' }),
    sessionMiddleware,
  );
  const authEvents = deps.authEvents ?? new AuthEvents();
  app.use('/api/auth', createAuthRouter(config, db, deps.loginRateLimit, authEvents));
  app.use('/api/profile', createProfileRouter(db, requireAuth));
  // Read-only service for history/stats (never needs presence).
  const readService = new MatchService({ db, isOnline: () => false });
  app.use('/api/taunts', createTauntsRouter(db, requireAuth, deps.tauntWriteLimit));
  app.use('/api/matches', createHistoryRouter(readService, requireAuth));
  app.use('/api/stats', createStatsRouter(readService, requireAuth));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  if (isProd) mountStatic(app, deps.webDistDir);

  const onError: ErrorRequestHandler = (err: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: status === 413 ? 'payload_too_large' : 'bad_request' });
      return;
    }
    logger.error('unhandled_error', { message: err instanceof Error ? err.message : 'unknown' });
    res.status(500).json({ error: 'internal_error' });
  };
  app.use(onError);

  return { app, sessionMiddleware, originGuard, authEvents };
}

function mountStatic(app: express.Express, override?: string): void {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dist = override ?? path.resolve(here, '../../web/dist');
  const indexFile = path.join(dist, 'index.html');
  if (!existsSync(indexFile)) {
    logger.warn('web_dist_missing');
    return;
  }
  app.use(express.static(dist, { index: false }));
  app.use((req, res, next) => {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      req.path.startsWith('/api') ||
      req.path.startsWith('/socket.io')
    ) {
      next();
      return;
    }
    res.sendFile(indexFile);
  });
}

import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';
import type { RequestHandler } from 'express';
import type pg from 'pg';
import type { AppConfig } from '../config/env.js';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}

export const SESSION_COOKIE_NAME = 'golu.sid';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function cookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  } as const;
}

/** Shared by HTTP and (Milestone 2) Socket.IO via io.engine.use(sessionMiddleware). */
export function createSessionMiddleware(config: AppConfig, pool: pg.Pool): RequestHandler {
  const PgStore = connectPgSimple(session);
  const store = new PgStore({
    pool,
    tableName: 'session',
    createTableIfMissing: false,
    pruneSessionInterval: config.nodeEnv === 'test' ? false : 60 * 15,
  });
  return session({
    name: SESSION_COOKIE_NAME,
    secret: config.sessionSecret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { ...cookieOptions(config), maxAge: THIRTY_DAYS_MS },
  });
}

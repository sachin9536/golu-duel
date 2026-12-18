import { eq } from 'drizzle-orm';
import type { Request, RequestHandler, Response } from 'express';
import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ProfileSettingsSchema } from '@golu/shared';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Db } from '../db/client.js';
import { playerProfiles, users } from '../db/schema.js';
import { logger } from '../observability/logger.js';
import { loadAuthUser } from './currentUser.js';
import type { AuthEvents } from './events.js';
import { verifyAgainstDummy, verifyPassword } from './password.js';
import { SESSION_COOKIE_NAME, cookieOptions } from './session.js';
import { normalizeUsername } from './username.js';

const LoginBody = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(200),
});

export interface RateLimitOptions {
  max: number;
  windowMs: number;
}

const DEFAULT_LIMIT: RateLimitOptions = { max: 10, windowMs: 15 * 60 * 1000 };

function limiter(opts: RateLimitOptions, key: (req: Request) => string): RequestHandler {
  return rateLimit({
    windowMs: opts.windowMs,
    limit: opts.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: key,
    handler: (_req, res) => {
      res.status(429).json({ error: 'too_many_attempts' });
    },
  });
}

/**
 * Keyed on username AND client IP: an anonymous attacker can only exhaust their own bucket, never
 * lock the real player out (the per-IP limiter still caps total guessing from one address).
 */
function bodyUsernameAndIp(req: Request): string {
  const ip = ipKeyGenerator(req.ip ?? 'unknown');
  const body: unknown = req.body;
  if (typeof body === 'object' && body !== null && 'username' in body) {
    const u = body.username;
    if (typeof u === 'string') return `user:${normalizeUsername(u).slice(0, 100)}|${ip}`;
  }
  return `user:|${ip}`;
}

function regenerate(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err: unknown) => {
      if (err) reject(err instanceof Error ? err : new Error('session regenerate failed'));
      else resolve();
    });
  });
}

function save(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((err: unknown) => {
      if (err) reject(err instanceof Error ? err : new Error('session save failed'));
      else resolve();
    });
  });
}

function destroy(req: Request): Promise<void> {
  return new Promise((resolve) => {
    req.session.destroy(() => {
      resolve();
    });
  });
}

export function createAuthRouter(
  config: AppConfig,
  db: Db,
  rateLimitOptions: RateLimitOptions = DEFAULT_LIMIT,
  authEvents?: AuthEvents,
): Router {
  const router = Router();
  const byIp = limiter(rateLimitOptions, (req) => `ip:${ipKeyGenerator(req.ip ?? 'unknown')}`);
  const byUser = limiter(rateLimitOptions, bodyUsernameAndIp);

  const invalid = (res: Response): void => {
    res.status(401).json({ error: 'invalid_credentials' });
  };

  router.post('/login', byIp, byUser, async (req, res, next) => {
    try {
      const parsed = LoginBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const username = normalizeUsername(parsed.data.username);
      const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
      const passwordOk = user
        ? await verifyPassword(user.passwordHash, parsed.data.password)
        : await verifyAgainstDummy(parsed.data.password);
      if (!user || !passwordOk || !user.isEnabled) {
        invalid(res);
        return;
      }
      await regenerate(req);
      req.session.userId = user.id;
      await save(req);
      await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
      const authUser = await loadAuthUser(db, user.id);
      if (!authUser) {
        invalid(res);
        return;
      }
      logger.info('login', { slot: user.slot });
      res.status(200).json({ user: authUser });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const userId = req.session.userId;
      const sessionId = req.sessionID;
      await destroy(req);
      if (userId !== undefined) authEvents?.emitLogout({ userId, sessionId });
      res.clearCookie(SESSION_COOKIE_NAME, cookieOptions(config));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      const userId = req.session.userId;
      if (userId === undefined) {
        res.status(401).json({ error: 'unauthenticated' });
        return;
      }
      const user = await loadAuthUser(db, userId);
      if (!user) {
        await destroy(req);
        res.clearCookie(SESSION_COOKIE_NAME, cookieOptions(config));
        res.status(401).json({ error: 'unauthenticated' });
        return;
      }
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const ProfilePatch = z.strictObject({
  displayName: z.string().trim().min(1).max(24).optional(),
  avatarId: z
    .string()
    .regex(/^[a-z0-9_-]{1,32}$/)
    .optional(),
  settings: ProfileSettingsSchema.optional(),
});

export function createProfileRouter(db: Db, requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  const load = async (userId: string) => {
    const [row] = await db
      .select()
      .from(playerProfiles)
      .where(eq(playerProfiles.userId, userId))
      .limit(1);
    return row;
  };
  const view = (row: NonNullable<Awaited<ReturnType<typeof load>>>) => ({
    displayName: row.displayName,
    avatarId: row.avatarId,
    settings: row.settingsJson,
  });

  router.get('/', async (req, res, next) => {
    try {
      const row = req.user ? await load(req.user.id) : undefined;
      if (!row) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json({ profile: view(row) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', async (req, res, next) => {
    try {
      const parsed = ProfilePatch.safeParse(req.body);
      const userId = req.user?.id;
      if (!parsed.success || userId === undefined) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const current = await load(userId);
      if (!current) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const existingSettings =
        typeof current.settingsJson === 'object' && current.settingsJson !== null
          ? (current.settingsJson as Record<string, unknown>)
          : {};
      const changes = {
        ...(parsed.data.displayName !== undefined && { displayName: parsed.data.displayName }),
        ...(parsed.data.avatarId !== undefined && { avatarId: parsed.data.avatarId }),
        ...(parsed.data.settings !== undefined && {
          settingsJson: { ...existingSettings, ...parsed.data.settings },
        }),
      };
      if (Object.keys(changes).length === 0) {
        res.json({ profile: view(current) });
        return;
      }
      const [updated] = await db
        .update(playerProfiles)
        .set(changes)
        .where(eq(playerProfiles.userId, userId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json({ profile: view(updated) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

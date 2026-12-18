import { and, asc, count, eq } from 'drizzle-orm';
import type { RequestHandler } from 'express';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  CUSTOM_TAUNT_MAX_COUNT,
  CreateTauntSchema,
  SAMPLE_TAUNTS,
  UpdateTauntSchema,
  type CustomTaunt,
} from '@golu/shared';
import type { RateLimitOptions } from '../auth/routes.js';
import type { Db } from '../db/client.js';
import { playerProfiles, playerTaunts } from '../db/schema.js';

const IdSchema = z.uuid();
export const DEFAULT_TAUNT_WRITE_LIMIT: RateLimitOptions = { max: 20, windowMs: 60_000 };

type TauntRow = typeof playerTaunts.$inferSelect;

function toView(row: TauntRow): CustomTaunt {
  return {
    id: row.id,
    text: row.text,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function createTauntsRouter(
  db: Db,
  requireAuth: RequestHandler,
  limit: RateLimitOptions = DEFAULT_TAUNT_WRITE_LIMIT,
): Router {
  const router = Router();
  router.use(requireAuth);

  const writeLimiter = rateLimit({
    windowMs: limit.windowMs,
    limit: limit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id ?? 'anonymous',
    validate: { keyGeneratorIpFallback: false },
    handler: (_req, res) => {
      res.status(429).json({ error: 'rate_limited' });
    },
  });

  /** Copies the generic sample lines into the user's own list exactly once. */
  async function seedSamplesOnce(userId: string): Promise<void> {
    await db.transaction(async (tx) => {
      const [profile] = await tx
        .select({ settings: playerProfiles.settingsJson })
        .from(playerProfiles)
        .where(eq(playerProfiles.userId, userId))
        .for('update');
      if (!profile) return;
      const settings = isRecord(profile.settings) ? profile.settings : {};
      if (settings.samplesSeeded === true) return;
      await tx.insert(playerTaunts).values(
        // Distinct timestamps keep the catalogue order stable when listing.
        SAMPLE_TAUNTS.slice(0, CUSTOM_TAUNT_MAX_COUNT).map((text, i) => ({
          userId,
          text,
          createdAt: new Date(Date.now() + i),
        })),
      );
      await tx
        .update(playerProfiles)
        .set({ settingsJson: { ...settings, samplesSeeded: true } })
        .where(eq(playerProfiles.userId, userId));
    });
  }

  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user?.id;
      if (userId === undefined) {
        res.status(401).json({ error: 'unauthenticated' });
        return;
      }
      await seedSamplesOnce(userId);
      const rows = await db
        .select()
        .from(playerTaunts)
        .where(eq(playerTaunts.userId, userId))
        .orderBy(asc(playerTaunts.createdAt), asc(playerTaunts.id));
      res.json(rows.map(toView));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', writeLimiter, async (req, res, next) => {
    try {
      const userId = req.user?.id;
      const parsed = CreateTauntSchema.safeParse(req.body);
      if (userId === undefined || !parsed.success) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const created = await db.transaction(async (tx) => {
        // Serialise per-user inserts so the cap cannot be raced.
        await tx
          .select({ id: playerProfiles.userId })
          .from(playerProfiles)
          .where(eq(playerProfiles.userId, userId))
          .for('update');
        const [c] = await tx
          .select({ n: count() })
          .from(playerTaunts)
          .where(eq(playerTaunts.userId, userId));
        if ((c?.n ?? 0) >= CUSTOM_TAUNT_MAX_COUNT) return null;
        const [row] = await tx
          .insert(playerTaunts)
          .values({ userId, text: parsed.data.text })
          .returning();
        return row ?? null;
      });
      if (!created) {
        res.status(409).json({ error: 'taunt_limit_reached' });
        return;
      }
      res.status(201).json(toView(created));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', writeLimiter, async (req, res, next) => {
    try {
      const userId = req.user?.id;
      const id = IdSchema.safeParse(req.params.id);
      const parsed = UpdateTauntSchema.safeParse(req.body);
      if (userId === undefined || !id.success || !parsed.success) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const [row] = await db
        .update(playerTaunts)
        .set({
          ...(parsed.data.text !== undefined && { text: parsed.data.text }),
          ...(parsed.data.enabled !== undefined && { enabled: parsed.data.enabled }),
          updatedAt: new Date(),
        })
        .where(and(eq(playerTaunts.id, id.data), eq(playerTaunts.userId, userId)))
        .returning();
      if (!row) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json(toView(row));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', writeLimiter, async (req, res, next) => {
    try {
      const userId = req.user?.id;
      const id = IdSchema.safeParse(req.params.id);
      if (userId === undefined || !id.success) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const rows = await db
        .delete(playerTaunts)
        .where(and(eq(playerTaunts.id, id.data), eq(playerTaunts.userId, userId)))
        .returning({ id: playerTaunts.id });
      if (rows.length === 0) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

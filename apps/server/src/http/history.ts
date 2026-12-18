import type { RequestHandler } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { HistoryQuerySchema } from '@golu/shared';
import type { MatchService } from '../matches/service.js';

const IdSchema = z.uuid();

export function createHistoryRouter(service: MatchService, requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const parsed = HistoryQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const before = parsed.data.before ? new Date(parsed.data.before) : undefined;
      res.json(await service.history({ limit: parsed.data.limit, ...(before && { before }) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const id = IdSchema.safeParse(req.params.id);
      if (!id.success) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      const detail = await service.detail(id.data);
      if (!detail) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createStatsRouter(service: MatchService, requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', async (_req, res, next) => {
    try {
      res.json(await service.leaderboard());
    } catch (err) {
      next(err);
    }
  });
  return router;
}

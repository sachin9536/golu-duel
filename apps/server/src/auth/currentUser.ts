import { eq } from 'drizzle-orm';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Db } from '../db/client.js';
import { playerProfiles, users } from '../db/schema.js';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  slot: number;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

/** Returns the enabled user or null when missing/disabled. */
export async function loadAuthUser(db: Db, userId: string): Promise<AuthUser | null> {
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      slot: users.slot,
      isEnabled: users.isEnabled,
      displayName: playerProfiles.displayName,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  const row = rows[0];
  if (!row?.isEnabled) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName ?? row.username,
    slot: row.slot,
  };
}

export function createRequireAuth(db: Db): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.session.userId;
    if (userId === undefined) {
      res.status(401).json({ error: 'unauthenticated' });
      return;
    }
    loadAuthUser(db, userId)
      .then((user) => {
        if (!user) {
          req.session.destroy(() => {
            res.status(401).json({ error: 'unauthenticated' });
          });
          return;
        }
        req.user = user;
        next();
      })
      .catch(next);
  };
}

import type { NextFunction, Request, RequestHandler, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface OriginGuard {
  isAllowedOrigin: (origin: string | undefined) => boolean;
  /** Rejects state-changing requests whose Origin/Referer is not allow-listed. */
  middleware: RequestHandler;
}

export function createOriginGuard(allowedOrigins: readonly string[]): OriginGuard {
  const allowed = new Set(allowedOrigins);
  const isAllowedOrigin = (origin: string | undefined): boolean =>
    origin !== undefined && allowed.has(origin);

  const middleware: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    let origin = req.get('origin');
    if (origin === undefined) {
      const referer = req.get('referer');
      if (referer !== undefined) {
        try {
          origin = new URL(referer).origin;
        } catch {
          origin = undefined;
        }
      }
    }
    if (!isAllowedOrigin(origin)) {
      res.status(403).json({ error: 'forbidden_origin' });
      return;
    }
    next();
  };
  return { isAllowedOrigin, middleware };
}

/** Requires application/json when a body is present (bodyless requests such as logout are fine). */
export const requireJsonBody: RequestHandler = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const length = Number(req.get('content-length') ?? '0');
  const hasBody = length > 0 || req.get('transfer-encoding') !== undefined;
  if (hasBody && !req.is('application/json')) {
    res.status(415).json({ error: 'unsupported_media_type' });
    return;
  }
  next();
};

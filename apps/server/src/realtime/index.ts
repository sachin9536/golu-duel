import { ServerResponse, type IncomingMessage, type Server as HttpServer } from 'node:http';
import { and, eq, sql } from 'drizzle-orm';
import express from 'express';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Server, type Socket } from 'socket.io';
import type { z } from 'zod';
import {
  ActionSubmitSchema,
  CatPetSchema,
  CharacterSelectSchema,
  EmptyPayloadSchema,
  MatchCreateSchema,
  MatchRefSchema,
  PlayerReadySchema,
  TauntSendSchema,
  type AckResponse,
  type ClientToServerEvents,
  type ErrorCode,
  type ServerToClientEvents,
} from '@golu/shared';
import type { AuthEvents } from '../auth/events.js';
import { loadAuthUser } from '../auth/currentUser.js';
import type { OriginGuard } from '../auth/origin.js';
import type { AppConfig } from '../config/env.js';
import type { Db } from '../db/client.js';
import { session } from '../db/schema.js';
import { ServiceError } from '../matches/errors.js';
import type { Done, Outbound } from '../matches/outbound.js';
import { toSlot } from '../matches/repo.js';
import { MatchService, type Actor } from '../matches/service.js';
import { logger } from '../observability/logger.js';
import { Presence } from './presence.js';

export type TypedServer = Server<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface RealtimeDeps {
  config: AppConfig;
  db: Db;
  sessionMiddleware: RequestHandler;
  originGuard: OriginGuard;
  authEvents?: AuthEvents;
  /** Interval for re-validating live sockets against the session table (default 30s). */
  revalidateMs?: number;
  /** Per-socket event budget (token bucket). Defaults: burst 40, refill 10/s. */
  eventBurst?: number;
  eventsPerSecond?: number;
  /** Interval of the turn-timer sweep (default 2s, COMBAT_RULES §16.6). */
  turnSweepMs?: number;
  /** Injectable clock for turn-timer deadlines (tests). */
  now?: () => Date;
}

export interface Realtime {
  io: TypedServer;
  service: MatchService;
  presence: Presence;
  /** Disconnect every socket of this user. */
  disconnectUser: (userId: string) => void;
  close: () => Promise<void>;
}

interface SocketCtx {
  userId: string;
  sessionId: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Reads the session populated by the shared session middleware from a raw handshake request. */
function sessionFromRequest(req: IncomingMessage): SocketCtx | null {
  if (!('session' in req) || !('sessionID' in req)) return null;
  const sess: unknown = req.session;
  const sid: unknown = req.sessionID;
  if (!isRecord(sess) || typeof sid !== 'string') return null;
  return typeof sess.userId === 'string' ? { userId: sess.userId, sessionId: sid } : null;
}

function sessJsonUserId(sess: unknown): string | null {
  return isRecord(sess) && typeof sess.userId === 'string' ? sess.userId : null;
}

type AckFn = (res: unknown) => void;
const isAckFn = (v: unknown): v is AckFn => typeof v === 'function';

function fail(code: ErrorCode, message: string, reason?: string): AckResponse {
  return { ok: false, error: { code, message, ...(reason !== undefined && { reason }) } };
}

function refererOrigin(referer: string | undefined): string | undefined {
  if (referer === undefined) return undefined;
  try {
    return new URL(referer).origin;
  } catch {
    return undefined;
  }
}

export function createRealtime(httpServer: HttpServer, deps: RealtimeDeps): Realtime {
  const { db, config, originGuard } = deps;
  const presence = new Presence();
  const service = new MatchService({
    db,
    isOnline: presence.isOnline,
    ...(deps.now !== undefined && { now: deps.now }),
  });
  const contexts = new WeakMap<TypedSocket, SocketCtx>();
  /** In-flight async work, awaited on close so shutdown (and tests) never race the pool. */
  const pending = new Set<Promise<void>>();
  const track = (work: Promise<void>): void => {
    pending.add(work);
    void work.finally(() => pending.delete(work));
  };

  const io: TypedServer = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: config.allowedOrigins, credentials: true },
    // Every legitimate payload is tiny; the 1 MB default only helps a flooder.
    maxHttpBufferSize: 16 * 1024,
    allowRequest: (req, callback) => {
      // Browsers omit Origin on same-origin GETs (the polling transport). Modern ones send the
      // unforgeable Sec-Fetch-Site header; iOS < 16.4 does not, so fall back to the Referer's
      // origin. WebSocket upgrades always carry Origin. The session cookie is still required.
      const origin = req.headers.origin;
      if (origin !== undefined) {
        callback(undefined, originGuard.isAllowedOrigin(origin));
        return;
      }
      const fetchSite = req.headers['sec-fetch-site'];
      if (fetchSite !== undefined) {
        callback(undefined, fetchSite === 'same-origin');
        return;
      }
      callback(undefined, originGuard.isAllowedOrigin(refererOrigin(req.headers.referer)));
    },
  });

  // Reuse the HTTP session: run express-session through a throw-away express app so the
  // handshake request is processed exactly like an HTTP one, then continue the engine chain.
  const pendingNext = new WeakMap<IncomingMessage, (err?: unknown) => void>();
  const realRes = new WeakMap<IncomingMessage, ServerResponse>();
  // express' `init` middleware points `req.res` at the detached response. engine.io's long-polling
  // transport answers through `req.res`, so it must be restored before the chain continues.
  const restoreRes = (req: IncomingMessage): void => {
    const original = realRes.get(req);
    if (original) Reflect.set(req, 'res', original);
  };
  const sessionApp = express();
  sessionApp.use(deps.sessionMiddleware);
  // Terminal handler: hand control back to the engine chain (never call express' next here,
  // its final handler would answer the handshake with a 404).
  sessionApp.use((req) => {
    restoreRes(req);
    pendingNext.get(req)?.();
  });
  sessionApp.use(((err: unknown, req, _res, _next) => {
    restoreRes(req);
    pendingNext.get(req)?.(err);
  }) satisfies ErrorRequestHandler);
  // A detached response is used on purpose: express-session hooks `writeHead` (via on-headers) to
  // set its cookie, and engine.io's handshake response does not tolerate that hook. Sockets never
  // need the cookie re-issued; the session is only read here.
  io.engine.use((req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
    pendingNext.set(req, next);
    realRes.set(req, res);
    sessionApp(req, new ServerResponse(req));
  });

  /** True when the session row still exists, is unexpired, and the user is still enabled. */
  async function validate(ctx: SocketCtx): Promise<Actor | null> {
    const [row] = await db
      .select({ sess: session.sess })
      .from(session)
      .where(and(eq(session.sid, ctx.sessionId), sql`${session.expire} >= now()`))
      .limit(1);
    if (!row || sessJsonUserId(row.sess) !== ctx.userId) return null;
    const user = await loadAuthUser(db, ctx.userId);
    return user ? { id: user.id, slot: toSlot(user.slot) } : null;
  }

  io.use((socket, next) => {
    const ctx = sessionFromRequest(socket.request);
    if (!ctx) {
      next(new Error('unauthenticated'));
      return;
    }
    validate(ctx).then(
      (actor) => {
        if (!actor) {
          next(new Error('unauthenticated'));
          return;
        }
        contexts.set(socket, ctx);
        next();
      },
      () => {
        // A DB failure is not an invalid session: let the client tell them apart and retry.
        next(new Error('server_error'));
      },
    );
  });

  function publish(o: Outbound): void {
    const op =
      o.target === 'lobby'
        ? io.to('lobby')
        : 'user' in o.target
          ? io.to(`user:${o.target.user}`)
          : io.to(`match:${o.target.match}`);
    o.send(op);
  }

  function applyEffects(effects: Done<unknown>['effects'], phase: 'before' | 'after'): void {
    if (phase === 'before' && effects.join) {
      const rooms = effects.join.userIds.map((id) => `user:${id}`);
      io.in(rooms).socketsJoin(`match:${effects.join.matchId}`);
    }
    if (phase === 'after') {
      for (const o of effects.out) publish(o);
      if (effects.leave)
        io.in(`match:${effects.leave.matchId}`).socketsLeave(`match:${effects.leave.matchId}`);
    }
  }

  const burst = deps.eventBurst ?? 40;
  const refillPerMs = (deps.eventsPerSecond ?? 10) / 1000;
  const buckets = new WeakMap<TypedSocket, { tokens: number; at: number; strikes: number }>();
  /** Per-socket token bucket; sustained excess (20 rejected events in a row) disconnects. */
  function takeToken(socket: TypedSocket): boolean {
    const now = Date.now();
    const b = buckets.get(socket) ?? { tokens: burst, at: now, strikes: 0 };
    b.tokens = Math.min(burst, b.tokens + (now - b.at) * refillPerMs);
    b.at = now;
    buckets.set(socket, b);
    if (b.tokens >= 1) {
      b.tokens -= 1;
      b.strikes = 0;
      return true;
    }
    b.strikes += 1;
    if (b.strikes >= 20) socket.disconnect(true);
    return false;
  }

  /**
   * Wraps a handler: ack tolerance, session re-check, Zod validation, error mapping.
   * Returns a variadic listener so it also copes with `emit(event, ack)` and missing acks.
   */
  function handler<T, R>(
    socket: TypedSocket,
    schema: z.ZodType<T>,
    run: (actor: Actor, payload: T) => Promise<Done<R>>,
  ): (...args: unknown[]) => void {
    return (...args: unknown[]) => {
      const last: unknown = args[args.length - 1];
      const ack: AckFn | null = isAckFn(last) ? last : null;
      const first: unknown = args[0];
      const raw: unknown = isAckFn(first) || first === undefined ? {} : first;
      const reply = (res: AckResponse | { ok: true; data?: unknown }): void => {
        if (ack) {
          try {
            ack(res);
          } catch (err) {
            logger.warn('ack_failed', { message: err instanceof Error ? err.message : 'unknown' });
          }
        }
      };
      // Cheap checks first: neither costs a DB round-trip.
      if (!takeToken(socket)) {
        reply(fail('rate_limited', 'Too many requests'));
        return;
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        reply(fail('invalid_payload', 'Invalid payload'));
        return;
      }
      track(
        (async () => {
          try {
            const ctx = contexts.get(socket);
            const actor = ctx ? await validate(ctx) : null;
            if (!actor) {
              reply(fail('unauthenticated', 'Please sign in again'));
              socket.disconnect(true);
              return;
            }
            const done = await run(actor, parsed.data);
            applyEffects(done.effects, 'before');
            reply(done.data === undefined ? { ok: true } : { ok: true, data: done.data });
            applyEffects(done.effects, 'after');
          } catch (err) {
            if (err instanceof ServiceError) {
              reply(fail(err.code, err.message, err.reason));
              return;
            }
            logger.error('socket_handler_error', {
              message: err instanceof Error ? err.message : 'unknown',
            });
            reply(fail('internal_error', 'Something went wrong'));
          }
        })(),
      );
    };
  }

  /** Auto-locks and resolves overdue rounds (turn timer) and publishes what that produced. */
  async function expireAndPublish(matchId?: string): Promise<void> {
    for (const effects of await service.expireOverdue(matchId)) {
      applyEffects(effects, 'before');
      applyEffects(effects, 'after');
    }
  }

  async function snapshotFor(socket: TypedSocket, actor: Actor) {
    // A reconnect after the deadline must see the already-resolved round, not a stale planning view.
    const openId = await service.openMatchIdFor(actor.id);
    if (openId) await expireAndPublish(openId);
    const snap = await service.snapshot(actor);
    await socket.join('lobby');
    if (snap.match) await socket.join(`match:${snap.match.matchId}`);
    return { data: snap, effects: { out: [] } };
  }

  io.on('connection', (socket) => {
    const ctx = contexts.get(socket);
    if (!ctx) {
      socket.disconnect(true);
      return;
    }
    const { userId } = ctx;
    const cameOnline = presence.add(userId);

    // Registered synchronously so no client event can be missed while we set up rooms.
    socket.on(
      'lobby:join',
      handler(socket, EmptyPayloadSchema, (a) => snapshotFor(socket, a)),
    );
    socket.on(
      'match:reconnect',
      handler(socket, EmptyPayloadSchema, (a) => snapshotFor(socket, a)),
    );
    socket.on(
      'match:create',
      handler(socket, MatchCreateSchema, (a, p) => service.createMatch(a, p)),
    );
    socket.on(
      'match:join',
      handler(socket, MatchRefSchema, (a, p) => service.joinMatch(a, p.matchId)),
    );
    socket.on(
      'match:leave',
      handler(socket, MatchRefSchema, (a, p) => service.leaveMatch(a, p.matchId)),
    );
    socket.on(
      'character:select',
      handler(socket, CharacterSelectSchema, (a, p) => service.selectCharacter(a, p)),
    );
    socket.on(
      'player:ready',
      handler(socket, PlayerReadySchema, (a, p) => service.setReady(a, p)),
    );
    socket.on(
      'action:submit',
      handler(socket, ActionSubmitSchema, (a, p) => service.submitAction(a, p)),
    );
    socket.on(
      'taunt:send',
      handler(socket, TauntSendSchema, (a, p) => service.sendTaunt(a, p)),
    );
    socket.on(
      'cat:pet',
      handler(socket, CatPetSchema, (a, p) => service.petCat(a, p)),
    );
    socket.on(
      'match:rematch-request',
      handler(socket, MatchRefSchema, (a, p) => service.rematchRequest(a, p.matchId)),
    );
    socket.on(
      'match:forfeit',
      handler(socket, MatchRefSchema, (a, p) => service.forfeit(a, p.matchId)),
    );

    socket.on('disconnect', () => {
      if (!presence.remove(userId)) return;
      track(
        (async () => {
          try {
            const matchId = await service.openMatchIdFor(userId);
            if (matchId) io.to(`match:${matchId}`).emit('player:disconnected', { userId });
            io.to('lobby').emit('lobby:state', await service.lobbyState());
          } catch (err) {
            logger.warn('disconnect_broadcast_failed', {
              message: err instanceof Error ? err.message : 'unknown',
            });
          }
        })(),
      );
    });

    track(
      (async () => {
        try {
          await socket.join(['lobby', `user:${userId}`]);
          const matchId = await service.openMatchIdFor(userId);
          if (matchId) await socket.join(`match:${matchId}`);
          const publicUser = await service.publicUser(userId);
          if (publicUser) socket.emit('auth:ready', { user: publicUser });
          if (cameOnline) {
            if (matchId) socket.to(`match:${matchId}`).emit('player:reconnected', { userId });
            io.to('lobby').emit('lobby:state', await service.lobbyState());
          }
        } catch (err) {
          logger.error('connection_setup_failed', {
            message: err instanceof Error ? err.message : 'unknown',
          });
          socket.disconnect(true);
        }
      })(),
    );
  });

  const disconnectWhere = (pred: (ctx: SocketCtx) => boolean): void => {
    for (const socket of io.sockets.sockets.values()) {
      const ctx = contexts.get(socket);
      if (ctx && pred(ctx)) socket.disconnect(true);
    }
  };
  deps.authEvents?.onLogout((e) => {
    disconnectWhere((c) => c.userId === e.userId && c.sessionId === e.sessionId);
  });

  // Sockets are only re-validated when they emit; CLI changes (disable, set-password) run in a
  // separate process, so also sweep periodically and drop sockets whose session is gone.
  let sweeping = false;
  const sweep = async (): Promise<void> => {
    if (sweeping) return;
    sweeping = true;
    try {
      for (const socket of [...io.sockets.sockets.values()]) {
        const ctx = contexts.get(socket);
        if (!ctx) continue;
        try {
          if (!(await validate(ctx))) socket.disconnect(true);
        } catch {
          // Transient DB error: keep the socket, retry on the next tick.
        }
      }
    } finally {
      sweeping = false;
    }
  };
  const sweepTimer = setInterval(() => {
    track(sweep());
  }, deps.revalidateMs ?? 30_000);
  sweepTimer.unref();

  // Turn timer: persisted deadlines are enforced here (and on snapshot/reconnect), so a restart
  // loses nothing. Overlapping ticks are skipped; the match mutex still guarantees exactly-once.
  let turnSweeping = false;
  const turnSweepTimer = setInterval(() => {
    if (turnSweeping) return;
    turnSweeping = true;
    track(
      expireAndPublish()
        .catch((err: unknown) => {
          logger.warn('turn_sweep_failed', {
            message: err instanceof Error ? err.message : 'unknown',
          });
        })
        .finally(() => {
          turnSweeping = false;
        }),
    );
  }, deps.turnSweepMs ?? 2000);
  turnSweepTimer.unref();

  return {
    io,
    service,
    presence,
    disconnectUser: (userId) => {
      disconnectWhere((c) => c.userId === userId);
    },
    close: async () => {
      clearInterval(sweepTimer);
      clearInterval(turnSweepTimer);
      await io.close();
      await Promise.allSettled([...pending]);
    },
  };
}

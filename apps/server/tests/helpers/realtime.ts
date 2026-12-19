import { randomUUID } from 'node:crypto';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import { io as ioClient, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { ActionCategory, ActionId, CharacterId } from '@golu/combat-engine';
import type {
  AckResponse,
  ActionAck,
  ClientToServerEvents,
  LobbySnapshot,
  MatchView,
  ServerToClientEvents,
} from '@golu/shared';
import { createRealtime, type Realtime } from '../../src/realtime/index.js';
import { matches } from '../../src/db/schema.js';
import { createApp } from '../../src/app.js';
import { AuthEvents } from '../../src/auth/events.js';
import type { RateLimitOptions } from '../../src/auth/routes.js';
import {
  PASSWORD_ONE,
  PASSWORD_TWO,
  TEST_ORIGIN,
  provisionBoth,
  testConfig,
  type buildTestApp,
} from './app.js';
import type { TestDb } from './db.js';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export interface LogEntry {
  event: string;
  payload: unknown;
}

export interface TestServer {
  url: string;
  app: ReturnType<typeof buildTestApp>['app'];
  realtime: Realtime;
  httpServer: HttpServer;
  close: () => Promise<void>;
}

export async function startTestServer(
  t: TestDb,
  opts: {
    tauntWriteLimit?: RateLimitOptions;
    revalidateMs?: number;
    eventBurst?: number;
    eventsPerSecond?: number;
    /** Turn-timer sweep interval (default: effectively off so tests drive expiry explicitly). */
    turnSweepMs?: number;
    now?: () => Date;
  } = {},
): Promise<TestServer> {
  const created = buildTestAppWithEvents(t, opts);
  const httpServer = createServer(created.app);
  const realtime = createRealtime(httpServer, {
    config: created.config,
    db: t.db,
    sessionMiddleware: created.sessionMiddleware,
    originGuard: created.originGuard,
    authEvents: created.authEvents,
    ...(opts.revalidateMs !== undefined && { revalidateMs: opts.revalidateMs }),
    ...(opts.eventBurst !== undefined && { eventBurst: opts.eventBurst }),
    ...(opts.eventsPerSecond !== undefined && { eventsPerSecond: opts.eventsPerSecond }),
    turnSweepMs: opts.turnSweepMs ?? 3_600_000,
    ...(opts.now !== undefined && { now: opts.now }),
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    app: created.app,
    realtime,
    httpServer,
    close: async () => {
      await realtime.close();
    },
  };
}

function buildTestAppWithEvents(t: TestDb, opts: { tauntWriteLimit?: RateLimitOptions }) {
  const config = testConfig();
  const authEvents = new AuthEvents();
  const created = createApp({
    config,
    pool: t.pool,
    db: t.db,
    loginRateLimit: { max: 1000, windowMs: 60_000 },
    authEvents,
    ...(opts.tauntWriteLimit && { tauntWriteLimit: opts.tauntWriteLimit }),
  });
  return { ...created, config };
}

export async function loginCookie(
  app: TestServer['app'],
  username: string,
  password: string,
): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Origin', TEST_ORIGIN)
    .send({ username, password });
  if (res.status !== 200) throw new Error(`login failed ${res.status}`);
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const first = raw?.[0];
  if (!first) throw new Error('no cookie');
  return first.split(';')[0] ?? '';
}

export class TestClient {
  readonly log: LogEntry[] = [];
  private waiters: Array<() => void> = [];
  constructor(
    readonly socket: ClientSocket,
    readonly cookie: string,
  ) {
    socket.onAny((event: string, ...args: unknown[]) => {
      this.log.push({ event, payload: args[0] });
      const w = this.waiters;
      this.waiters = [];
      w.forEach((f) => {
        f();
      });
    });
  }

  events(name: string): unknown[] {
    return this.log.filter((l) => l.event === name).map((l) => l.payload);
  }

  /** Resolves with the first logged event (past or future) matching name + predicate. */
  async waitFor<K extends keyof ServerToClientEvents>(
    name: K,
    pred: (p: Parameters<ServerToClientEvents[K]>[0]) => boolean = () => true,
    timeoutMs = 5000,
  ): Promise<Parameters<ServerToClientEvents[K]>[0]> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      for (const l of this.log) {
        if (l.event === name) {
          const p = l.payload as Parameters<ServerToClientEvents[K]>[0];
          if (pred(p)) return p;
        }
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`timeout waiting for ${name}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, remaining);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  emit<T>(event: keyof ClientToServerEvents, payload: unknown): Promise<AckResponse<T>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`ack timeout for ${event}`));
      }, 5000);
      (this.socket as Socket).emit(event, payload, (res: AckResponse<T>) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  async ok<T>(event: keyof ClientToServerEvents, payload: unknown): Promise<T> {
    const res = await this.emit<T>(event, payload);
    if (!res.ok) throw new Error(`${event} failed: ${res.error.code}`);
    return (res as { data: T }).data;
  }

  snapshot(): Promise<LobbySnapshot> {
    return this.ok<LobbySnapshot>('lobby:join', {});
  }

  submit(
    matchId: string,
    round: number,
    actionId: ActionId,
    submissionId = randomUUID(),
    prediction?: ActionCategory | null,
  ) {
    return this.emit<ActionAck>('action:submit', {
      matchId,
      round,
      actionId,
      submissionId,
      ...(prediction !== undefined && { prediction }),
    });
  }

  /** Emits with arbitrary arguments (abuse tests). */
  raw(event: string, ...args: unknown[]): void {
    (this.socket as Socket).emit(event, ...args);
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}

export function connectClient(
  server: TestServer,
  cookie: string,
  origin: string = TEST_ORIGIN,
): Promise<TestClient> {
  const socket: ClientSocket = ioClient(server.url, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { cookie, origin },
  });
  const client = new TestClient(socket, cookie);
  return new Promise((resolve, reject) => {
    socket.on('connect_error', (err) => {
      reject(err);
    });
    socket.connect();
    client.waitFor('auth:ready').then(() => {
      resolve(client);
    }, reject);
  });
}

export interface Duo {
  server: TestServer;
  alice: TestClient;
  bob: TestClient;
  cleanup: () => Promise<void>;
}

/** Fresh server with both players logged in and connected. */
export async function setupDuo(t: TestDb): Promise<Duo> {
  await t.truncateAll();
  await provisionBoth(t);
  const server = await startTestServer(t);
  const aliceCookie = await loginCookie(server.app, 'alice', PASSWORD_ONE);
  const bobCookie = await loginCookie(server.app, 'bob_2', PASSWORD_TWO);
  const alice = await connectClient(server, aliceCookie);
  const bob = await connectClient(server, bobCookie);
  return {
    server,
    alice,
    bob,
    cleanup: async () => {
      alice.disconnect();
      bob.disconnect();
      await server.close();
    },
  };
}

/** Alice creates, Bob joins, both pick characters and ready up -> active match (round 1). */
export async function startMatch(
  duo: Duo,
  chars: [CharacterId, CharacterId] = ['pyromancer', 'frost_witch'],
  extra: {
    options?: { mode: 'standard' | 'quick'; turnSeconds: 30 | null };
    loadouts?: [ActionId[] | undefined, ActionId[] | undefined];
  } = {},
): Promise<string> {
  const view = await duo.alice.ok<MatchView>(
    'match:create',
    extra.options ? { options: extra.options } : {},
  );
  const matchId = view.matchId;
  await duo.bob.ok('match:join', { matchId });
  await duo.alice.ok('character:select', { matchId, characterId: chars[0] });
  await duo.bob.ok('character:select', { matchId, characterId: chars[1] });
  const [l1, l2] = extra.loadouts ?? [undefined, undefined];
  await duo.alice.ok('player:ready', { matchId, ready: true, ...(l1 && { loadout: l1 }) });
  await duo.bob.ok('player:ready', { matchId, ready: true, ...(l2 && { loadout: l2 }) });
  await duo.alice.waitFor('match:started');
  return matchId;
}

/** Edits the canonical engine state directly (tests only). */
export async function patchState(
  t: TestDb,
  matchId: string,
  edit: (state: { players: Array<{ health: number; mana: number }> }) => void,
): Promise<void> {
  const [row] = await t.db.select().from(matches).where(eq(matches.id, matchId));
  const state = row?.stateJson as { players: Array<{ health: number; mana: number }> };
  edit(state);
  await t.db.update(matches).set({ stateJson: state }).where(eq(matches.id, matchId));
}

import http from 'node:http';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LobbyState, MatchView } from '@golu/shared';
import { setEnabled } from '../src/auth/accounts.js';
import { matches } from '../src/db/schema.js';
import { PASSWORD_ONE, PASSWORD_TWO, TEST_ORIGIN, provisionBoth } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import {
  connectClient,
  loginCookie,
  setupDuo,
  startMatch,
  startTestServer,
  type Duo,
} from './helpers/realtime.js';

let t: TestDb;
let duo: Duo | null = null;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});
afterEach(async () => {
  await duo?.cleanup();
  duo = null;
});

describe('handshake', () => {
  it('rejects unauthenticated, bad-origin and disabled-user handshakes', async () => {
    await t.truncateAll();
    await provisionBoth(t);
    const server = await startTestServer(t);
    try {
      await expect(connectClient(server, '')).rejects.toThrow('unauthenticated');
      await expect(connectClient(server, 'golu.sid=s%3Anonsense.invalid')).rejects.toThrow(
        'unauthenticated',
      );
      const cookie = await loginCookie(server.app, 'alice', PASSWORD_ONE);
      await expect(connectClient(server, cookie, 'http://evil.example')).rejects.toThrow();
      await expect(connectClient(server, cookie, '')).rejects.toThrow();
      const ok = await connectClient(server, cookie);
      const ready = await ok.waitFor('auth:ready');
      expect(ready.user).toMatchObject({ username: 'alice', slot: 1 });
      ok.disconnect();

      await setEnabled(t.db, 'alice', false);
      await expect(connectClient(server, cookie)).rejects.toThrow('unauthenticated');
    } finally {
      await server.close();
    }
  });

  it('accepts a same-origin polling GET without Origin only when Sec-Fetch-Site says same-origin', async () => {
    await t.truncateAll();
    await provisionBoth(t);
    const server = await startTestServer(t);
    try {
      const cookie = await loginCookie(server.app, 'alice', PASSWORD_ONE);
      const status = (headers: Record<string, string>): Promise<number> =>
        new Promise((resolve, reject) => {
          http
            .get(`${server.url}/socket.io/?EIO=4&transport=polling`, { headers }, (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            })
            .on('error', reject);
        });
      expect(await status({ cookie, 'sec-fetch-site': 'same-origin' })).toBe(200);
      expect(await status({ cookie, 'sec-fetch-site': 'cross-site' })).toBe(403);
      expect(await status({ cookie })).toBe(403);
      // Old iOS (no Sec-Fetch-Site): the Referer's origin is checked against the allowlist.
      expect(await status({ cookie, referer: `${TEST_ORIGIN}/play` })).toBe(200);
      expect(await status({ cookie, referer: 'http://evil.example/x' })).toBe(403);
      expect(await status({ cookie, referer: 'not a url' })).toBe(403);
    } finally {
      await server.close();
    }
  });

  it('disconnects the sockets of a logged-out session and re-checks the session per event', async () => {
    duo = await setupDuo(t);
    const { alice, bob, server } = duo;
    expect((await alice.snapshot()).match).toBeNull();
    const closed = new Promise<void>((resolve) => {
      alice.socket.once('disconnect', () => {
        resolve();
      });
    });
    await request(server.app)
      .post('/api/auth/logout')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', alice.cookie)
      .expect(204);
    await closed;
    expect(alice.socket.connected).toBe(false);
    expect(bob.socket.connected).toBe(true);

    // Disabling a user (CLI path deletes nothing from this process) is caught on the next event.
    await setEnabled(t.db, 'bob_2', false);
    const res = await bob.emit('lobby:join', {});
    expect(res).toMatchObject({ ok: false, error: { code: 'unauthenticated' } });
    await vi_waitDisconnected(bob);
  });

  it('rate limits event floods and disconnects sustained abusers', async () => {
    await t.truncateAll();
    await provisionBoth(t);
    const server = await startTestServer(t, { eventBurst: 5, eventsPerSecond: 0.001 });
    try {
      const cookie = await loginCookie(server.app, 'alice', PASSWORD_ONE);
      const c = await connectClient(server, cookie);
      const results: string[] = [];
      for (let i = 0; i < 8; i++) {
        const res = await c.emit('match:join', { matchId: 'not-a-uuid' });
        results.push(res.ok ? 'ok' : res.error.code);
      }
      expect(results.slice(0, 5)).toEqual(Array<string>(5).fill('invalid_payload'));
      expect(results.slice(5)).toEqual(Array<string>(3).fill('rate_limited'));
      for (let i = 0; i < 25; i++) c.raw('match:join', { matchId: 'x' });
      await vi_waitDisconnected(c);
      expect(c.socket.connected).toBe(false);
    } finally {
      await server.close();
    }
  });

  it('drops idle sockets whose session was revoked out-of-process', async () => {
    await t.truncateAll();
    await provisionBoth(t);
    const server = await startTestServer(t, { revalidateMs: 50 });
    try {
      const aliceCookie = await loginCookie(server.app, 'alice', PASSWORD_ONE);
      const bobCookie = await loginCookie(server.app, 'bob_2', PASSWORD_TWO);
      const alice = await connectClient(server, aliceCookie);
      const bob = await connectClient(server, bobCookie);
      // CLI path: deletes session rows / flips is_enabled with no in-process notification.
      await setEnabled(t.db, 'alice', false);
      await vi_waitDisconnected(alice);
      expect(alice.socket.connected).toBe(false);
      expect(bob.socket.connected).toBe(true);
      bob.disconnect();
    } finally {
      await server.close();
    }
  });

  it('survives missing acks, non-function acks and invalid payloads', async () => {
    duo = await setupDuo(t);
    const { alice } = duo;
    alice.raw('match:join', { matchId: 'not-a-uuid' });
    alice.raw('match:join', { matchId: 'x' }, 'not a function');
    alice.raw('action:submit');
    const res = await alice.emit('match:join', { matchId: 'not-a-uuid' });
    expect(res).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    const extra = await alice.emit('match:create', { surprise: true });
    expect(extra).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    expect(alice.socket.connected).toBe(true);
    // lobby:join works with only an ack argument as well.
    const snap = await new Promise<{ ok: boolean }>((resolve) => {
      alice.raw('lobby:join', (r: { ok: boolean }) => {
        resolve(r);
      });
    });
    expect(snap.ok).toBe(true);
  });
});

function vi_waitDisconnected(c: { socket: { connected: boolean } }): Promise<void> {
  return new Promise((resolve) => {
    const tick = (): void => {
      if (!c.socket.connected) resolve();
      else setTimeout(tick, 20);
    };
    tick();
  });
}

describe('presence and lobby', () => {
  it('reflects online players and broadcasts lobby:state / player events', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const snap = await alice.snapshot();
    expect(snap.lobby.players.map((p) => [p.slot, p.online])).toEqual([
      [1, true],
      [2, true],
    ]);
    expect(snap.lobby.openMatch).toBeNull();

    const matchId = await startMatch(duo);
    bob.log.length = 0;
    alice.disconnect();
    const lobby: LobbyState = await bob.waitFor('lobby:state', (l) => !l.players[0]?.online);
    expect(lobby.players[0]?.online).toBe(false);
    await bob.waitFor('player:disconnected');

    // Disconnecting never changes the match.
    const [row] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(row?.status).toBe('active');
    expect(row?.stateVersion).toBe(1);

    const cookie = await loginCookie(duo.server.app, 'alice', PASSWORD_ONE);
    const back = await connectClient(duo.server, cookie);
    await bob.waitFor('player:reconnected');
    const re = await back.ok<{ match: MatchView }>('match:reconnect', {});
    expect(re.match.matchId).toBe(matchId);
    expect(re.match.status).toBe('active');
    back.disconnect();
  });
});

describe('setup flow', () => {
  it('create / join / select / ready / start, with errors', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const created = await alice.ok<MatchView>('match:create', {});
    expect(created.status).toBe('setup');
    expect(created.players[0].userId).toBeTruthy();
    expect(created.players[1]).toBeNull();
    expect(await alice.emit('match:create', {})).toMatchObject({
      ok: false,
      error: { code: 'match_already_open' },
    });
    expect(await bob.emit('match:create', {})).toMatchObject({
      ok: false,
      error: { code: 'match_already_open' },
    });
    expect(await bob.emit('match:join', { matchId: crypto.randomUUID() })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    const joined = await bob.ok<MatchView>('match:join', { matchId: created.matchId });
    expect(joined.yourSlot).toBe(2);
    const ss = await alice.waitFor('match:state', (v) => v.players[1] !== null);
    expect(ss.players[1]?.displayName).toBe('Bob B');

    expect(
      await alice.emit('player:ready', { matchId: created.matchId, ready: true }),
    ).toMatchObject({ ok: false, error: { code: 'not_ready_to_start' } });
    await alice.ok('character:select', { matchId: created.matchId, characterId: 'pyromancer' });
    await alice.ok('player:ready', { matchId: created.matchId, ready: true });
    // Changing character resets ready.
    const changed = await alice.ok<MatchView>('character:select', {
      matchId: created.matchId,
      characterId: 'stormcaller',
    });
    expect(changed.players[0].ready).toBe(false);
    expect(changed.players[0].characterId).toBe('stormcaller');

    await alice.ok('player:ready', { matchId: created.matchId, ready: true });
    await bob.ok('character:select', { matchId: created.matchId, characterId: 'shadow_mage' });
    await bob.ok('player:ready', { matchId: created.matchId, ready: true });
    const a = await alice.waitFor('match:started');
    const b = await bob.waitFor('match:started');
    expect(a.status).toBe('active');
    expect(a.round).toBe(1);
    expect(a.stateVersion).toBe(1);
    expect(a.yourSlot).toBe(1);
    expect(b.yourSlot).toBe(2);
    expect(a.players[0].combat?.characterId).toBe('stormcaller');
    expect(a.players[1]?.combat?.characterId).toBe('shadow_mage');
    expect(a.availableActions.length).toBeGreaterThan(0);
    expect(
      await alice.emit('character:select', { matchId: created.matchId, characterId: 'pyromancer' }),
    ).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
  });

  it('leaving a setup match abandons it and frees the lobby', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const m = await alice.ok<MatchView>('match:create', {});
    await bob.ok('match:join', { matchId: m.matchId });
    expect(await alice.emit('match:leave', { matchId: m.matchId })).toMatchObject({ ok: true });
    const state = await bob.waitFor('match:state', (v) => v.status === 'abandoned');
    expect(state.outcome).toEqual({ kind: 'cancelled' });
    const [row] = await t.db.select().from(matches).where(eq(matches.id, m.matchId));
    expect(row).toMatchObject({ status: 'abandoned', endReason: 'cancelled' });
    expect(await bob.ok<MatchView>('match:create', {})).toMatchObject({ status: 'setup' });
  });
});

/** Rules 2.0.0 server behaviour: arenas, event draws, prediction privacy, v1 continuation, cat skins. */
import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ARENA_IDS,
  ARENA_POOL,
  ROUND_EVENT_IDS,
  SURGE_ELEMENTS,
  createInitialState,
  type CombatEvent,
  type MatchState,
} from '@golu/combat-engine';
import type { LobbySnapshot, MatchView, RoundResolutionView } from '@golu/shared';
import { matchEvents, matchRounds, matches, playerProfiles } from '../src/db/schema.js';
import { PASSWORD_ONE, TEST_ORIGIN } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import { loginCookie, setupDuo, startMatch, type Duo } from './helpers/realtime.js';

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

const matchRow = async (id: string) =>
  (await t.db.select().from(matches).where(eq(matches.id, id)))[0];

/** Edits the stored engine state with a loose type (tests only). */
async function editState(matchId: string, edit: (s: Record<string, unknown>) => void) {
  const row = await matchRow(matchId);
  const state = row?.stateJson as Record<string, unknown>;
  edit(state);
  await t.db.update(matches).set({ stateJson: state }).where(eq(matches.id, matchId));
}

describe('migration 0002', () => {
  it('adds a nullable arena_id text column and keeps old rows valid', async () => {
    const col = await t.pool.query(
      `select data_type, is_nullable from information_schema.columns
       where table_name = 'matches' and column_name = 'arena_id'`,
    );
    expect(col.rows).toEqual([{ data_type: 'text', is_nullable: 'YES' }]);
    const applied = await t.pool.query(
      'select count(*)::int as n from drizzle.__drizzle_migrations',
    );
    expect(applied.rows[0]).toEqual({ n: 4 });
  });
});

describe('arena', () => {
  it('is chosen at creation, stored, and visible during character select', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const view = await alice.ok<MatchView>('match:create', {});
    expect(view.phase).toBe('setup');
    expect(ARENA_POOL).toContain(view.arena.id);
    expect(view.roundEvent).toBeNull();
    expect((await matchRow(view.matchId))?.arenaId).toBe(view.arena.id);

    const lobby: LobbySnapshot = await bob.snapshot();
    expect(lobby.lobby.openMatch?.arenaId).toBe(view.arena.id);
    const joined = await bob.ok<MatchView>('match:join', { matchId: view.matchId });
    expect(joined.arena.id).toBe(view.arena.id);

    await alice.ok('character:select', { matchId: view.matchId, characterId: 'pyromancer' });
    await bob.ok('character:select', { matchId: view.matchId, characterId: 'frost_witch' });
    await alice.ok('player:ready', { matchId: view.matchId, ready: true });
    await bob.ok('player:ready', { matchId: view.matchId, ready: true });
    const started = await alice.waitFor('match:started');
    expect(started.arena.id).toBe(view.arena.id);
    expect((await matchRow(view.matchId))?.stateJson).toMatchObject({
      arenaId: view.arena.id,
      rulesVersion: '2.2.0',
    });
  });

  it('picks a pool arena for rematches too', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await alice.ok('match:forfeit', { matchId });
    await alice.ok('match:rematch-request', { matchId });
    const next = await bob.ok<MatchView>('match:rematch-request', { matchId });
    expect(next.matchId).not.toBe(matchId);
    expect(ARENA_POOL).toContain(next.arena.id);
    expect((await matchRow(next.matchId))?.arenaId).toBe(next.arena.id);
  });

  it('only ever draws from the pool (never the neutral legacy arena)', () => {
    expect(ARENA_POOL).not.toContain('moonlit_plains');
    expect(ARENA_IDS).toContain('moonlit_plains');
  });
});

describe('round events', () => {
  it('records the event draws in rng_draws and persists the start events', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    for (const round of [1, 2]) {
      const [a, b] = [
        await alice.submit(matchId, round, 'dodge'),
        await bob.submit(matchId, round, 'dodge'),
      ];
      expect(a.ok && b.ok).toBe(true);
      await alice.waitFor('round:resolved', (p) => p.resolution.round === round);
    }
    const rounds = await t.db
      .select()
      .from(matchRounds)
      .where(eq(matchRounds.matchId, matchId))
      .orderBy(asc(matchRounds.roundNumber));
    expect(rounds[0]?.rngDraws).toEqual([]);
    const draws = rounds[1]?.rngDraws as number[];
    expect(draws.length).toBeGreaterThanOrEqual(1);

    const stored = await t.db
      .select()
      .from(matchEvents)
      .where(eq(matchEvents.matchId, matchId))
      .orderBy(asc(matchEvents.roundNumber), asc(matchEvents.sequenceNumber));
    const roundTwo = stored
      .filter((e) => e.roundNumber === 2)
      .map((e) => e.payloadJson as CombatEvent);
    const types = roundTwo.map((e) => e.type);
    const startedAt = types.indexOf('ROUND_STARTED');
    expect(types[startedAt + 1]).toBe('ROUND_EVENT');
    const ev = roundTwo[startedAt + 1];
    if (ev?.type !== 'ROUND_EVENT') throw new Error('expected ROUND_EVENT');
    expect(ev.round).toBe(3);
    expect(ROUND_EVENT_IDS[draws[0] as number]).toBe(ev.event.id);
    if (ev.event.id === 'elemental_surge') {
      expect(draws).toHaveLength(2);
      expect(SURGE_ELEMENTS[draws[1] as number]).toBe(ev.event.element);
    } else {
      expect(draws).toHaveLength(1);
    }

    const view = (await alice.snapshot()).match as MatchView;
    expect(view.round).toBe(3);
    expect(view.roundEvent).toEqual(ev.event);
    const resolved = alice.events('round:resolved').at(-1) as { resolution: RoundResolutionView };
    expect(resolved.resolution.events.some((e) => e.type === 'ROUND_EVENT')).toBe(true);
  });
});

describe('prediction', () => {
  it('keeps the pending prediction private until the round resolves', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    const mark = bob.log.length;
    const ack = await alice.submit(matchId, 1, 'stone_wall', randomUUID(), 'utility');
    expect(ack).toMatchObject({ ok: true, data: { duplicate: false } });
    if (ack.ok) expect(ack.data.view.yourLockedPrediction).toBe('utility');
    await bob.waitFor('opponent:action-locked');
    const reconnect = await bob.snapshot();

    const scan = (v: unknown) =>
      JSON.stringify(v, (key, value: unknown) => (key === 'availableActions' ? undefined : value));
    const received = scan(bob.log.slice(mark));
    expect(received).not.toContain('"utility"');
    expect(received).not.toContain('stone_wall');
    expect(scan(reconnect)).not.toContain('"utility"');
    expect(reconnect.match?.yourLockedPrediction).toBeNull();
    // Alice's own reconnect still shows it to her.
    expect((await alice.snapshot()).match?.yourLockedPrediction).toBe('utility');
    // It is stored with the commitment, privately.
    const [row] = await t.db.select().from(matchRounds).where(eq(matchRounds.roundNumber, 1));
    expect(row?.p1Action).toEqual({ actionId: 'stone_wall', prediction: 'utility' });

    await bob.submit(matchId, 1, 'dodge');
    const resolved = await alice.waitFor('round:resolved');
    const reveal = resolved.resolution.events.find(
      (e) => e.type === 'ACTION_REVEALED' && e.player === 0,
    );
    expect(reveal).toMatchObject({ prediction: 'utility' });
    const spent = resolved.resolution.events.find((e) => e.type === 'MANA_SPENT' && e.player === 0);
    expect(spent).toMatchObject({ predictionSurcharge: 0 });
    expect(resolved.resolution.events.some((e) => e.type === 'PREDICTION_RESOLVED')).toBe(true);
    // The next round's view no longer carries the old prediction.
    expect(resolved.view.yourLockedPrediction).toBeNull();
  });

  it('is idempotent only for the same prediction and rejects unavailable or unaffordable ones', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    const sub = randomUUID();
    expect(await alice.submit(matchId, 1, 'stone_wall', sub, 'attack')).toMatchObject({ ok: true });
    expect(await alice.submit(matchId, 1, 'stone_wall', sub, 'attack')).toMatchObject({
      ok: true,
      data: { duplicate: true },
    });
    expect(await alice.submit(matchId, 1, 'stone_wall', sub, 'defence')).toMatchObject({
      ok: false,
      error: { code: 'already_locked' },
    });
    expect(await alice.submit(matchId, 1, 'stone_wall', sub, null)).toMatchObject({
      ok: false,
      error: { code: 'already_locked' },
    });

    await editState(matchId, (s) => {
      const players = s.players as Array<Record<string, unknown>>;
      if (players[1]) players[1].predictionReadyOnRound = 5;
      if (players[1]) players[1].mana = 1;
    });
    expect(await bob.submit(matchId, 1, 'dodge', randomUUID(), 'attack')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'prediction_unavailable' },
    });
    await editState(matchId, (s) => {
      const players = s.players as Array<Record<string, unknown>>;
      if (players[1]) players[1].predictionReadyOnRound = 1;
    });
    // Free Read: a guess costs no extra mana, so 1 mana cannot cover the 2-mana Dodge with or without it.
    expect(await bob.submit(matchId, 1, 'dodge', randomUUID(), 'attack')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'insufficient_mana' },
    });
    await editState(matchId, (s) => {
      const players = s.players as Array<Record<string, unknown>>;
      if (players[1]) players[1].mana = 2;
    });
    expect(await bob.submit(matchId, 1, 'dodge', randomUUID(), 'attack')).toMatchObject({
      ok: true,
    });
  });

  it('rejects an invalid prediction category at the schema boundary', async () => {
    duo = await setupDuo(t);
    const matchId = await startMatch(duo);
    expect(
      await duo.alice.emit('action:submit', {
        matchId,
        round: 1,
        actionId: 'dodge',
        submissionId: randomUUID(),
        prediction: 'fireball',
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
  });
});

describe('v1 to v2 continuation', () => {
  it('resolves a round for a hand-built 1.0.1 in-progress match', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    // Rewrite the stored state to the exact 1.0.1 shape: no arena, event, passive or prediction.
    const v1 = JSON.parse(
      JSON.stringify(createInitialState(['pyromancer', 'frost_witch'])),
    ) as Record<string, unknown>;
    v1.rulesVersion = '1.0.1';
    delete v1.arenaId;
    delete v1.roundEvent;
    for (const key of ['options', 'maxHealth', 'hazardWarning', 'suddenDeath']) {
      Reflect.deleteProperty(v1, key);
    }
    for (const p of v1.players as Array<Record<string, unknown>>) {
      delete p.loadout;
      delete p.passive;
      delete p.predictionReadyOnRound;
    }
    await t.db
      .update(matches)
      .set({ stateJson: v1, arenaId: null, rulesVersion: '1.0.1' })
      .where(eq(matches.id, matchId));

    const view = (await alice.snapshot()).match as MatchView;
    expect(view.arena.id).toBe('moonlit_plains');
    expect(view.roundEvent).toBeNull();
    expect(view.players[0].combat?.passive).toEqual({
      stacks: 0,
      unbreakableUsed: false,
      elusiveRound: null,
    });
    expect(view.players[0].combat?.predictionReadyOnRound).toBe(1);

    expect(await alice.submit(matchId, 1, 'fireball')).toMatchObject({ ok: true });
    expect(await bob.submit(matchId, 1, 'dodge')).toMatchObject({ ok: true });
    const resolved = await alice.waitFor('round:resolved');
    expect(resolved.resolution.events.some((e) => e.type === 'ATTACK_DODGED')).toBe(true);
    const state = (await matchRow(matchId))?.stateJson as MatchState;
    expect(state).toMatchObject({ rulesVersion: '2.2.0', arenaId: 'moonlit_plains', round: 2 });
    expect(state.players[0].passive).toBeDefined();

    // A finished v1 match is also readable (history/detail use the same parse path).
    await alice.ok('match:forfeit', { matchId });
  });
});

describe('cat skin', () => {
  it('validates settings and exposes each player skin in the match view', async () => {
    duo = await setupDuo(t);
    const { alice, bob, server } = duo;
    const cookie = await loginCookie(server.app, 'alice', PASSWORD_ONE);
    const patch = (body: unknown) =>
      request(server.app)
        .patch('/api/profile')
        .set('Origin', TEST_ORIGIN)
        .set('Cookie', cookie)
        .send(body as object);
    expect((await patch({ settings: { catSkin: 'golden' } })).status).toBe(400);
    expect((await patch({ settings: { masterVolume: 2 } })).status).toBe(400);
    expect((await patch({ settings: { masterVolume: -0.1 } })).status).toBe(400);
    const ok = await patch({ settings: { catSkin: 'frost', masterVolume: 0.4 } });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      profile: { settings: { catSkin: 'frost', masterVolume: 0.4 } },
    });
    // Vibration is a boolean preference.
    expect((await patch({ settings: { vibration: 'yes' } })).status).toBe(400);
    const vib = await patch({ settings: { vibration: false } });
    expect(vib.status).toBe(200);
    expect(vib.body).toMatchObject({ profile: { settings: { vibration: false } } });
    // Existing settings fields keep working.
    expect((await patch({ settings: { musicVolume: 0.3, masterMuted: false } })).status).toBe(200);

    const matchId = await startMatch(duo);
    const view = (await bob.snapshot()).match as MatchView;
    expect(view.players[0].catSkin).toBe('frost');
    expect(view.players[1]?.catSkin).toBe('classic');
    expect(((await alice.snapshot()).match as MatchView).matchId).toBe(matchId);

    // A stored garbage value never reaches clients.
    await t.db.update(playerProfiles).set({ settingsJson: { catSkin: 'nope' } });
    expect(((await bob.snapshot()).match as MatchView).players[0].catSkin).toBe('classic');
  });
});

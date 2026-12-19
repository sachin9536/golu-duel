/** Rules 2.1.0 server behaviour: options, spellbooks, privacy, turn timer, hazards, 2.0 continuation. */
import { asc, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ACTION_IDS,
  DEFAULT_SPELLBOOKS,
  DRAFT_POOL,
  createInitialState,
  type ActionId,
} from '@golu/combat-engine';
import type { LobbySnapshot, MatchView } from '@golu/shared';
import { matchEvents, matchPlayers, matchRounds, matches } from '../src/db/schema.js';
import { PASSWORD_ONE, PASSWORD_TWO, provisionBoth } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import {
  connectClient,
  loginCookie,
  setupDuo,
  startMatch,
  startTestServer,
  type Duo,
  type TestServer,
} from './helpers/realtime.js';

let t: TestDb;
let duo: Duo | null = null;
let extra: TestServer | null = null;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});
afterEach(async () => {
  await duo?.cleanup();
  duo = null;
  await extra?.close();
  extra = null;
});

const matchRow = async (id: string) =>
  (await t.db.select().from(matches).where(eq(matches.id, id)))[0];
const roundRows = (id: string) =>
  t.db
    .select()
    .from(matchRounds)
    .where(eq(matchRounds.matchId, id))
    .orderBy(asc(matchRounds.roundNumber));
const past = () => new Date(Date.now() - 1000);

async function editState(matchId: string, edit: (s: Record<string, unknown>) => void) {
  const row = await matchRow(matchId);
  const state = row?.stateJson as Record<string, unknown>;
  edit(state);
  await t.db.update(matches).set({ stateJson: state }).where(eq(matches.id, matchId));
}

/** Fire-heavy spellbook that has nothing in common with Pyromancer's recommended one for shadow_drain. */
const BOOK_A: ActionId[] = [
  'fireball',
  'water_surge',
  'ice_shard',
  'lightning_bolt',
  'shadow_drain',
  'stone_wall',
  'dodge',
];
const BOOK_B: ActionId[] = [
  'counterspell',
  'lallu_defence',
  'billi_summon',
  'khushi_steal',
  'decoy_spell',
  'fake_ultimate',
  'spell_reflection',
];

describe('migration 0003', () => {
  it('adds only nullable / defaulted columns', async () => {
    const cols = await t.pool.query(
      `select table_name, column_name, data_type, is_nullable, column_default
         from information_schema.columns
        where (table_name, column_name) in
          (('matches','options_json'), ('match_rounds','deadline_at'), ('match_players','loadout_json'))
        order by table_name`,
    );
    expect(cols.rows).toEqual([
      {
        table_name: 'match_players',
        column_name: 'loadout_json',
        data_type: 'jsonb',
        is_nullable: 'YES',
        column_default: null,
      },
      {
        table_name: 'match_rounds',
        column_name: 'deadline_at',
        data_type: 'timestamp with time zone',
        is_nullable: 'YES',
        column_default: null,
      },
      {
        table_name: 'matches',
        column_name: 'options_json',
        data_type: 'jsonb',
        is_nullable: 'NO',
        column_default: "'{}'::jsonb",
      },
    ]);
    const applied = await t.pool.query(
      'select count(*)::int as n from drizzle.__drizzle_migrations',
    );
    expect(applied.rows[0]).toEqual({ n: 4 });
  });
});

describe('match options', () => {
  it('are stored, shown to both players, applied to the state and kept by a rematch', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const created = await alice.ok<MatchView>('match:create', {
      options: { mode: 'quick', turnSeconds: 30 },
    });
    expect(created.options).toEqual({ mode: 'quick', turnSeconds: 30 });
    expect(created.maxHealth).toBe(60);
    expect((await matchRow(created.matchId))?.optionsJson).toEqual({
      mode: 'quick',
      turnSeconds: 30,
    });
    const lobby: LobbySnapshot = await bob.snapshot();
    expect(lobby.lobby.openMatch?.options).toEqual({ mode: 'quick', turnSeconds: 30 });
    const joined = await bob.ok<MatchView>('match:join', { matchId: created.matchId });
    expect(joined.options).toEqual({ mode: 'quick', turnSeconds: 30 });
    await alice.ok('match:leave', { matchId: created.matchId });

    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch'], {
      options: { mode: 'quick', turnSeconds: 30 },
    });
    const started = await alice.waitFor('match:started', (v) => v.matchId === matchId);
    expect(started.options).toEqual({ mode: 'quick', turnSeconds: 30 });
    expect(started.maxHealth).toBe(60);
    expect(started.players[0].combat).toMatchObject({ health: 60, mana: 6 });
    expect(started.suddenDeath).toBe(false);
    expect(started.hazardWarning).toBeNull();
    const [r1] = await roundRows(matchId);
    expect(r1?.deadlineAt).not.toBeNull();
    const msLeft = (r1?.deadlineAt?.getTime() ?? 0) - Date.now();
    expect(msLeft).toBeGreaterThan(25_000);
    expect(msLeft).toBeLessThanOrEqual(30_000);
    expect(started.roundDeadline).toBe(r1?.deadlineAt?.toISOString());

    await alice.ok('match:forfeit', { matchId });
    await alice.ok('match:rematch-request', { matchId });
    const next = await bob.ok<MatchView>('match:rematch-request', { matchId });
    expect(next.options).toEqual({ mode: 'quick', turnSeconds: 30 });
    expect((await matchRow(next.matchId))?.optionsJson).toEqual({ mode: 'quick', turnSeconds: 30 });
  });

  it('default to standard mode without a timer and reject invalid options', async () => {
    duo = await setupDuo(t);
    const { alice } = duo;
    for (const options of [
      { mode: 'huge', turnSeconds: null },
      { mode: 'standard', turnSeconds: 45 },
      { mode: 'standard' },
      { mode: 'standard', turnSeconds: null, extra: true },
    ]) {
      expect(await alice.emit('match:create', { options })).toMatchObject({
        ok: false,
        error: { code: 'invalid_payload' },
      });
    }
    expect(await alice.emit('match:create', { surprise: 1 })).toMatchObject({ ok: false });
    const view = await alice.ok<MatchView>('match:create', {});
    expect(view.options).toEqual({ mode: 'standard', turnSeconds: null });
    expect(view.maxHealth).toBe(100);
    expect(view.roundDeadline).toBeNull();
    await alice.ok('match:leave', { matchId: view.matchId });
    const matchId = await startMatch(duo);
    const [r1] = await roundRows(matchId);
    expect(r1?.deadlineAt).toBeNull();
  });
});

describe('spellbook loadouts', () => {
  it('rejects anything but exactly seven distinct draft-pool picks at the boundary', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const { matchId } = await alice.ok<MatchView>('match:create', {});
    await bob.ok('match:join', { matchId });
    await alice.ok('character:select', { matchId, characterId: 'pyromancer' });
    const bad: unknown[] = [
      BOOK_A.slice(0, 6),
      [...BOOK_A, 'counterspell'],
      [...BOOK_A.slice(0, 6), 'fireball'],
      [...BOOK_A.slice(0, 6), 'banka_yadav'],
      [...BOOK_A.slice(0, 6), 'inferno'],
      [...BOOK_A.slice(0, 6), 'hesitate'],
      [...BOOK_A.slice(0, 6), 'nonsense'],
      'fireball',
    ];
    for (const loadout of bad) {
      expect(await alice.emit('player:ready', { matchId, ready: true, loadout })).toMatchObject({
        ok: false,
        error: { code: 'invalid_payload' },
      });
    }
    expect(
      await alice.emit('player:ready', { matchId, ready: true, loadout: BOOK_A, extra: 1 }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    const rows = await t.db.select().from(matchPlayers).where(eq(matchPlayers.matchId, matchId));
    expect(rows.every((r) => !r.isReady && r.loadoutJson === null)).toBe(true);
  });

  it('keeps the opponent loadout private in setup and public once active', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const { matchId } = await alice.ok<MatchView>('match:create', {});
    const bobJoin = await bob.ok<MatchView>('match:join', { matchId });
    expect(bobJoin.players[0].loadout).toBeNull();
    await alice.ok('character:select', { matchId, characterId: 'pyromancer' });
    await bob.ok('character:select', { matchId, characterId: 'frost_witch' });
    const aliceView = await alice.ok<MatchView>('player:ready', {
      matchId,
      ready: false,
      loadout: BOOK_A,
    });
    expect(aliceView.yourLoadout).toEqual(BOOK_A);
    expect(aliceView.players[0].loadout).toEqual(BOOK_A);
    expect(aliceView.players[1]?.loadout).toBeNull();
    expect((await bob.snapshot()).match?.players[0].loadout).toBeNull();
    expect((await alice.snapshot()).match?.yourLoadout).toEqual(BOOK_A);
    await bob.ok('player:ready', { matchId, ready: false, loadout: BOOK_B });

    // Everything Bob received so far (broadcasts, lobby, ack, snapshot) never carried Alice's picks.
    for (const l of bob.log) {
      if (l.event === 'match:state' || l.event === 'match:started') {
        const v = l.payload as MatchView;
        expect(v.yourSlot).toBe(2);
        expect(v.players[0].loadout).toBeNull();
        expect(v.yourLoadout === null || v.yourLoadout.join() === BOOK_B.join()).toBe(true);
      }
      if (l.event === 'lobby:state') expect(JSON.stringify(l.payload)).not.toContain('loadout');
    }
    for (const l of alice.log) {
      if (l.event === 'match:state') {
        expect((l.payload as MatchView).players[1]?.loadout ?? null).toBeNull();
      }
    }

    await alice.ok('player:ready', { matchId, ready: true });
    await bob.ok('player:ready', { matchId, ready: true });
    const started = await bob.waitFor('match:started');
    expect(started.players[0].loadout).toEqual(BOOK_A);
    expect(started.players[1]?.loadout).toEqual(BOOK_B);
    const aliceStarted = await alice.waitFor('match:started');
    expect(aliceStarted.players[1]?.loadout).toEqual(BOOK_B);
    // A reconnect sees both as well.
    expect((await bob.snapshot()).match?.players[0].loadout).toEqual(BOOK_A);
  });

  it('defaults to the recommended spellbook and limits the hand to loadout plus the fixed cards', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch']);
    const view = (await alice.snapshot()).match as MatchView;
    expect(view.players[0].loadout).toEqual(DEFAULT_SPELLBOOKS.pyromancer);
    const hand = view.availableActions.map((a) => a.actionId).sort();
    expect(hand).toEqual(
      [...DEFAULT_SPELLBOOKS.pyromancer, 'flame_burst', 'inferno', 'banka_yadav'].sort(),
    );
    // shadow_drain is in the pool but not in Pyromancer's recommended book.
    expect(DRAFT_POOL).toContain('shadow_drain');
    expect(await alice.submit(matchId, 1, 'shadow_drain')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'not_in_loadout' },
    });
    expect(await bob.submit(matchId, 1, 'flame_burst')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'not_your_signature' },
    });
    expect(await alice.submit(matchId, 1, 'dodge')).toMatchObject({ ok: true });
  });

  it('honours a chosen spellbook in the engine hand', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch'], {
      loadouts: [BOOK_A, BOOK_B],
    });
    expect(await alice.submit(matchId, 1, 'shadow_drain')).toMatchObject({ ok: true });
    expect(await bob.submit(matchId, 1, 'fireball')).toMatchObject({
      ok: false,
      error: { reason: 'not_in_loadout' },
    });
  });
});

describe('hesitate', () => {
  it('can never be submitted by a client', async () => {
    duo = await setupDuo(t);
    const matchId = await startMatch(duo);
    expect(await duo.alice.submit(matchId, 1, 'hesitate' as ActionId)).toMatchObject({
      ok: false,
      error: { code: 'invalid_payload' },
    });
    expect((ACTION_IDS as readonly string[]).includes('hesitate')).toBe(false);
  });
});

describe('turn timer', () => {
  const timed = { options: { mode: 'standard' as const, turnSeconds: 30 as const } };

  it('auto-locks hesitate after the deadline and resolves exactly once, even when raced', async () => {
    duo = await setupDuo(t);
    const { alice, bob, server } = duo;
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch'], timed);
    expect(await alice.submit(matchId, 1, 'fireball')).toMatchObject({ ok: true });
    expect(await server.realtime.service.expireOverdue()).toHaveLength(0); // not due yet

    await t.db
      .update(matchRounds)
      .set({ deadlineAt: past() })
      .where(eq(matchRounds.matchId, matchId));
    const results = await Promise.all([
      server.realtime.service.expireOverdue(),
      server.realtime.service.expireOverdue(),
      server.realtime.service.expireOverdue(),
    ]);
    expect(results.flat()).toHaveLength(1);

    const rounds = await roundRows(matchId);
    expect(rounds).toHaveLength(2);
    expect(rounds[0]).toMatchObject({ phase: 'resolved', p2Action: { actionId: 'hesitate' } });
    expect(rounds[0]?.p1Action).toMatchObject({ actionId: 'fireball' });
    expect(rounds[1]?.deadlineAt?.getTime()).toBeGreaterThan(Date.now() + 25_000);
    const events = await t.db.select().from(matchEvents).where(eq(matchEvents.matchId, matchId));
    const revealed = events.filter((e) => e.roundNumber === 1 && e.eventType === 'ACTION_REVEALED');
    expect(revealed).toHaveLength(2);
    expect(JSON.stringify(revealed.map((e) => e.payloadJson))).toContain('"hesitate"');

    // The match advanced exactly one round.
    const view = (await bob.snapshot()).match as MatchView;
    expect(view).toMatchObject({ round: 2, phase: 'planning', yourLockedAction: null });
    expect(view.lastResolution?.round).toBe(1);
    expect(view.players[0].combat?.health).toBe(100); // fireball resolved
    expect(view.players[1]?.combat?.health).toBeLessThan(100);
    // Late clients get a stale-round error, a duplicate lock cannot happen.
    expect(await bob.submit(matchId, 1, 'dodge')).toMatchObject({
      ok: false,
      error: { code: 'stale_round' },
    });
  });

  it('is run by the periodic sweep and published to both players', async () => {
    await t.truncateAll();
    await provisionBoth(t);
    extra = await startTestServer(t, { turnSweepMs: 40 });
    const a = await connectClient(extra, await loginCookie(extra.app, 'alice', PASSWORD_ONE));
    const b = await connectClient(extra, await loginCookie(extra.app, 'bob_2', PASSWORD_TWO));
    const pair = { server: extra, alice: a, bob: b, cleanup: () => Promise.resolve() };
    const matchId = await startMatch(pair, ['pyromancer', 'frost_witch'], timed);
    await t.db
      .update(matchRounds)
      .set({ deadlineAt: past() })
      .where(eq(matchRounds.matchId, matchId));
    const ra = await a.waitFor('round:resolved', (p) => p.resolution.round === 1);
    await b.waitFor('round:resolved', (p) => p.resolution.round === 1);
    expect(ra.resolution.events.filter((e) => e.type === 'ACTION_REVEALED')).toHaveLength(2);
    expect(ra.view.round).toBe(2);
    expect(ra.resolution.dialogue.map((d) => d.triggerEvent)).toContain('TURN_TIMEOUT');
    await a.waitFor('round:started', (p) => p.round === 2);
    expect(a.events('round:resolved')).toHaveLength(1);
    expect((await roundRows(matchId)).length).toBe(2);
    a.disconnect();
    b.disconnect();
  });

  it('survives a restart: the deadline is read from the database and a reconnect resolves it', async () => {
    duo = await setupDuo(t);
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch'], timed);
    const [r1] = await roundRows(matchId);
    expect(r1?.deadlineAt).not.toBeNull();
    await duo.cleanup(); // the "old process" goes away; nothing is kept in memory
    duo = null;
    await t.db
      .update(matchRounds)
      .set({ deadlineAt: past() })
      .where(eq(matchRounds.matchId, matchId));

    extra = await startTestServer(t); // sweep effectively off: only the reconnect check can fire
    const b = await connectClient(extra, await loginCookie(extra.app, 'bob_2', PASSWORD_TWO));
    const snap = await b.snapshot();
    expect(snap.match).toMatchObject({ round: 2, phase: 'planning' });
    expect(snap.match?.lastResolution?.round).toBe(1);
    expect((await roundRows(matchId)).filter((r) => r.phase === 'resolved')).toHaveLength(1);
    // A second reconnect does not resolve anything again.
    await b.snapshot();
    expect(await roundRows(matchId)).toHaveLength(2);
    b.disconnect();
  });

  it('rejects a late lock once the deadline has passed', async () => {
    duo = await setupDuo(t);
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch'], timed);
    await t.db
      .update(matchRounds)
      .set({ deadlineAt: past() })
      .where(eq(matchRounds.matchId, matchId));
    expect(await duo.alice.submit(matchId, 1, 'dodge')).toMatchObject({
      ok: false,
      error: { code: 'wrong_phase', reason: 'time_up' },
    });
  });

  it('never touches matches without a timer', async () => {
    duo = await setupDuo(t);
    const matchId = await startMatch(duo);
    expect(await duo.server.realtime.service.expireOverdue()).toHaveLength(0);
    expect(await roundRows(matchId)).toHaveLength(1);
  });
});

describe('arena hazards', () => {
  it('shows the warning in the round before and records the trigger', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch']);
    await editState(matchId, (s) => {
      s.arenaId = 'volcanic_crater';
      s.round = 3;
    });
    await t.db.update(matches).set({ arenaId: 'volcanic_crater' }).where(eq(matches.id, matchId));
    await Promise.all([alice.submit(matchId, 1, 'dodge'), bob.submit(matchId, 1, 'dodge')]);
    const warned = await alice.waitFor('round:resolved', (p) => p.resolution.round === 1);
    expect(warned.resolution.events).toContainEqual({
      type: 'HAZARD_WARNING',
      hazardId: 'eruption',
      onRound: 5,
    });
    expect(warned.view.hazardWarning).toEqual({ hazardId: 'eruption', onRound: 5 });

    await Promise.all([alice.submit(matchId, 2, 'dodge'), bob.submit(matchId, 2, 'dodge')]);
    const hit = await alice.waitFor('round:resolved', (p) => p.resolution.round === 2);
    const trigger = hit.resolution.events.find((e) => e.type === 'HAZARD_TRIGGERED');
    expect(trigger).toMatchObject({ hazardId: 'eruption', round: 5 });
    expect(hit.view.hazardWarning).toBeNull();
    expect(hit.view.players[0].combat?.health).toBe(92);
    expect(hit.view.players[1]?.combat?.health).toBe(92);
    const stored = await t.db.select().from(matchEvents).where(eq(matchEvents.matchId, matchId));
    expect(stored.some((e) => e.eventType === 'HAZARD_TRIGGERED')).toBe(true);
  });
});

describe('a 2.0 active match', () => {
  it('keeps playing: normalised state, unrestricted hand, no timer, rules upgraded on resolve', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo, ['pyromancer', 'frost_witch']);
    const v20 = JSON.parse(
      JSON.stringify(
        createInitialState(['pyromancer', 'frost_witch'], { arenaId: 'sunken_shrine' }),
      ),
    ) as Record<string, unknown>;
    v20.rulesVersion = '2.0.0';
    for (const key of ['options', 'maxHealth', 'hazardWarning', 'suddenDeath'] as const) {
      Reflect.deleteProperty(v20, key);
    }
    for (const p of v20.players as Array<Record<string, unknown>>) delete p.loadout;
    await t.db
      .update(matches)
      .set({ stateJson: v20, optionsJson: {}, rulesVersion: '2.0.0', arenaId: 'sunken_shrine' })
      .where(eq(matches.id, matchId));
    await t.db
      .update(matchPlayers)
      .set({ loadoutJson: null })
      .where(eq(matchPlayers.matchId, matchId));

    const view = (await alice.snapshot()).match as MatchView;
    expect(view).toMatchObject({
      rulesVersion: '2.0.0',
      maxHealth: 100,
      suddenDeath: false,
      hazardWarning: null,
      roundDeadline: null,
    });
    expect(view.options).toEqual({ mode: 'standard', turnSeconds: null });
    expect(view.availableActions).toHaveLength(ACTION_IDS.length);
    expect(view.players[0].loadout).toHaveLength(DRAFT_POOL.length);

    expect(await alice.submit(matchId, 1, 'shadow_drain')).toMatchObject({ ok: true });
    expect(await bob.submit(matchId, 1, 'dodge')).toMatchObject({ ok: true });
    await alice.waitFor('round:resolved');
    expect((await matchRow(matchId))?.stateJson).toMatchObject({
      rulesVersion: '2.1.0',
      options: { mode: 'standard', turnSeconds: null },
      maxHealth: 100,
      round: 2,
    });
  });
});

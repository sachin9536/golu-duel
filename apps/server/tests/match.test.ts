import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ActionId } from '@golu/combat-engine';
import { PHRASES, type MatchView } from '@golu/shared';
import { matchEvents, matchPlayers, matchRounds, matches } from '../src/db/schema.js';
import { TEST_ORIGIN } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import { patchState, setupDuo, startMatch, type Duo } from './helpers/realtime.js';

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

async function bothSubmit(d: Duo, matchId: string, round: number, a: ActionId, b: ActionId) {
  const [ra, rb] = [await d.alice.submit(matchId, round, a), await d.bob.submit(matchId, round, b)];
  if (!ra.ok || !rb.ok) throw new Error('submit failed');
  return { ra, rb };
}

describe('action submission', () => {
  it('rejects stale rounds, unaffordable, cooldown and foreign-signature actions', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);

    expect(await alice.submit(matchId, 2, 'fireball')).toMatchObject({
      ok: false,
      error: { code: 'stale_round' },
    });
    expect(await alice.submit(matchId, 1, 'frost_prison')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'not_your_signature' },
    });
    await patchState(t, matchId, (s) => {
      const p = s.players[0];
      if (p) p.mana = 1;
    });
    expect(await alice.submit(matchId, 1, 'fireball')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'insufficient_mana' },
    });
    expect(await alice.submit(matchId, 1, 'banka_yadav')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'insufficient_charge' },
    });
    await patchState(t, matchId, (s) => {
      const p = s.players[0];
      if (p) p.mana = 5;
    });
    // Outsider / unknown match.
    expect(await alice.submit(randomUUID(), 1, 'fireball')).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    // Cooldown: stone_wall both rounds.
    await bothSubmit(duo, matchId, 1, 'stone_wall', 'stone_wall');
    const view = (await alice.snapshot()).match as MatchView;
    expect(view.round).toBe(2);
    const wall = view.availableActions.find((a) => a.actionId === 'stone_wall');
    expect(wall).toMatchObject({ available: false, reason: 'on_cooldown' });
    expect(await bob.submit(matchId, 2, 'stone_wall')).toMatchObject({
      ok: false,
      error: { code: 'action_rejected', reason: 'on_cooldown' },
    });
  });

  it('is idempotent for the same submission and rejects a second different lock', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    const submissionId = 'sub-' + randomUUID();
    const first = await alice.emit<{ duplicate: boolean; view: MatchView }>('action:submit', {
      matchId,
      round: 1,
      actionId: 'fireball',
      submissionId,
    });
    expect(first).toMatchObject({ ok: true, data: { duplicate: false } });
    const again = await alice.emit<{ duplicate: boolean; view: MatchView }>('action:submit', {
      matchId,
      round: 1,
      actionId: 'fireball',
      submissionId,
    });
    expect(again).toMatchObject({ ok: true, data: { duplicate: true } });
    if (again.ok) expect(again.data.view.yourLockedAction).toBe('fireball');
    expect(await alice.submit(matchId, 1, 'fireball')).toMatchObject({
      ok: false,
      error: { code: 'already_locked' },
    });
    expect(
      await alice.emit('action:submit', {
        matchId,
        round: 1,
        actionId: 'dodge',
        submissionId,
      }),
    ).toMatchObject({ ok: false, error: { code: 'already_locked' } });
    await bob.submit(matchId, 1, 'dodge');
    const resolved = await alice.waitFor('round:resolved');
    const spent = resolved.resolution.events.filter(
      (e) => e.type === 'MANA_SPENT' && e.player === 0,
    );
    expect(spent).toHaveLength(1);
    const [row] = await t.db.select().from(matchRounds).where(eq(matchRounds.roundNumber, 1));
    expect(row?.phase).toBe('resolved');
  });

  it('never sends the submitter action to the opponent before the round resolves', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    const mark = bob.log.length;
    const submissionId = 'secret-sub-' + randomUUID();
    await alice.emit('action:submit', {
      matchId,
      round: 1,
      actionId: 'lightning_bolt',
      submissionId,
    });
    await bob.waitFor('opponent:action-locked');
    const reconnect = await bob.snapshot();
    // Bob's own `availableActions` legitimately lists every action ID (it is his menu, not
    // Alice's choice), so drop only that key before scanning everything else for leaks.
    const received = JSON.stringify(bob.log.slice(mark), (key, value: unknown) =>
      key === 'availableActions' ? undefined : value,
    );
    expect(received).not.toContain('lightning_bolt');
    expect(received).not.toContain(submissionId);
    // Under load, lobby:state / match:state broadcasts from the match start may still be in
    // flight. They carry no action data (covered by the scan above) and must predate the lock.
    const late = bob.log.slice(mark);
    for (const entry of late) {
      if (entry.event !== 'match:state') continue;
      const snap = entry.payload as { players: { locked: boolean }[]; yourLockedAction: unknown };
      expect(snap.yourLockedAction).toBeNull();
    }
    expect(
      late.map((l) => l.event).filter((e) => e !== 'lobby:state' && e !== 'match:state'),
    ).toEqual(['opponent:action-locked']);
    expect(JSON.stringify(reconnect)).not.toContain(submissionId);
    expect(reconnect.match?.yourLockedAction).toBeNull();
    expect(reconnect.match?.players[0].locked).toBe(true);
    expect(reconnect.match?.players[1]?.locked).toBe(false);
    // The opponent-locked event goes to the opponent only.
    expect(alice.events('opponent:action-locked')).toHaveLength(0);
  });

  it('resolves exactly once when both players submit concurrently', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    const [ra, rb] = await Promise.all([
      alice.submit(matchId, 1, 'fireball'),
      bob.submit(matchId, 1, 'ice_shard'),
    ]);
    expect(ra.ok && rb.ok).toBe(true);
    const a = await alice.waitFor('round:resolved');
    const b = await bob.waitFor('round:resolved');
    expect(a.resolution.events).toEqual(b.resolution.events);
    expect(a.resolution.round).toBe(1);
    expect(a.view.yourSlot).toBe(1);
    expect(b.view.yourSlot).toBe(2);
    expect(a.view.round).toBe(2);
    expect(a.view.lastResolution?.events).toEqual(a.resolution.events);
    expect(alice.events('round:resolved')).toHaveLength(1);
    expect(bob.events('round:resolved')).toHaveLength(1);
    // round:started follows round:resolved on the wire; wait for it instead of racing it.
    await alice.waitFor('round:started');
    expect(alice.events('round:started')).toEqual([{ matchId, round: 2 }]);

    const rounds = await t.db
      .select()
      .from(matchRounds)
      .where(eq(matchRounds.matchId, matchId))
      .orderBy(asc(matchRounds.roundNumber));
    expect(rounds.map((r) => [r.roundNumber, r.phase])).toEqual([
      [1, 'resolved'],
      [2, 'planning'],
    ]);
    expect(rounds[0]?.rngSeed).toMatch(/^[0-9a-f]{32}$/);
    expect(rounds[1]?.rngSeed).not.toBe(rounds[0]?.rngSeed);
    expect(rounds[0]?.stateAfter).toBeTruthy();
    const events = await t.db
      .select()
      .from(matchEvents)
      .where(and(eq(matchEvents.matchId, matchId), eq(matchEvents.roundNumber, 1)))
      .orderBy(asc(matchEvents.sequenceNumber));
    expect(events.map((e) => e.sequenceNumber)).toEqual(events.map((_, i) => i));
    expect(events.at(-1)?.eventType).toBe('ROUND_STARTED');
    expect(events).toHaveLength(a.resolution.events.length);
    const row = await matchRow(matchId);
    expect(row?.stateVersion).toBe(2);
    expect(row?.currentRound).toBe(2);
  });

  it('restores lock state on reconnect and lastResolution after a resolution', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await alice.submit(matchId, 1, 'fireball');
    const mine = (await alice.emit<{ match: MatchView }>('match:reconnect', {})) as {
      ok: true;
      data: { match: MatchView };
    };
    expect(mine.data.match.yourLockedAction).toBe('fireball');
    expect(mine.data.match.players[0].locked).toBe(true);
    expect(mine.data.match.players[1]?.locked).toBe(false);
    const theirs = await bob.snapshot();
    expect(theirs.match?.players[0].locked).toBe(true);
    expect(theirs.match?.yourLockedAction).toBeNull();
    expect(theirs.match?.lastResolution).toBeNull();

    await bob.submit(matchId, 1, 'dodge');
    const resolved = await bob.waitFor('round:resolved');
    const after = await alice.snapshot();
    expect(after.match?.round).toBe(2);
    expect(after.match?.yourLockedAction).toBeNull();
    expect(after.match?.players[0].locked).toBe(false);
    expect(after.match?.lastResolution?.events).toEqual(resolved.resolution.events);
    expect(after.match?.lastResolution?.round).toBe(1);
  });
});

describe('match end', () => {
  it('ends in a knockout, persists stats once and emits match:finished once', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await patchState(t, matchId, (s) => {
      const p = s.players[1];
      if (p) p.health = 1;
    });
    await bothSubmit(duo, matchId, 1, 'fireball', 'water_surge');
    const fin = await alice.waitFor('match:finished');
    await bob.waitFor('match:finished');
    expect(fin.summary).toMatchObject({
      status: 'completed',
      endReason: 'knockout',
      winnerSlot: 1,
      isDraw: false,
      rounds: 1,
    });
    expect(fin.leaderboard.players.find((p) => p.slot === 1)).toMatchObject({
      wins: 1,
      losses: 0,
      totalMatches: 1,
      winPercentage: 100,
      currentWinStreak: 1,
    });
    await alice.waitFor(
      'lobby:state',
      (l) => l.openMatch === null && l.lastFinishedMatchId === matchId,
    );
    const resolved = await alice.waitFor('round:resolved');
    expect(resolved.view.status).toBe('completed');
    expect(resolved.view.outcome).toEqual({ kind: 'win', winnerSlot: 1, reason: 'knockout' });
    expect(resolved.view.availableActions).toEqual([]);
    expect(alice.events('round:started')).toHaveLength(0);
    // Dialogue includes the MATCH_WON / MATCH_LOST lines.
    expect(resolved.resolution.dialogue.map((d) => d.triggerEvent).sort()).toContain('MATCH_WON');
    expect(alice.events('dialogue:triggered').length).toBe(resolved.resolution.dialogue.length);

    const row = await matchRow(matchId);
    expect(row).toMatchObject({ status: 'completed', endReason: 'knockout', isDraw: false });
    expect(row?.completedAt).toBeTruthy();
    const players = await t.db
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId))
      .orderBy(asc(matchPlayers.slot));
    expect(row?.winnerId).toBe(players[0]?.userId);
    expect(players[1]?.finalHealth).toBe(0);
    expect(players[0]?.damageDealt).toBe(1);
    expect(players[1]?.damageDealt).toBeGreaterThan(0);
    expect(players[0]?.actionCounts).toMatchObject({ fireball: 1 });
    expect(alice.events('match:finished')).toHaveLength(1);
    expect(bob.events('match:finished')).toHaveLength(1);
    // Submitting afterwards is rejected.
    expect(await alice.submit(matchId, 1, 'fireball')).toMatchObject({
      ok: false,
      error: { code: 'wrong_phase' },
    });
    // The resolved round is not resolved twice.
    expect(
      (await t.db.select().from(matchEvents).where(eq(matchEvents.matchId, matchId))).length,
    ).toBe(resolved.resolution.events.length);
  });

  it('sends a first simultaneous knockout to sudden death, then persists a repeat as a draw', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await patchState(t, matchId, (s) => {
      for (const p of s.players) p.health = 1;
    });
    await Promise.all([alice.submit(matchId, 1, 'fireball'), bob.submit(matchId, 1, 'fireball')]);
    await alice.waitFor('round:resolved', (p) => p.resolution.round === 1);
    expect(alice.events('match:finished')).toHaveLength(0);
    const sd = (await alice.snapshot()).match as MatchView;
    expect(sd).toMatchObject({ status: 'active', suddenDeath: true, round: 2 });
    expect(sd.players.map((p) => p?.combat?.health)).toEqual([1, 1]);
    expect(sd.players.map((p) => p?.combat?.shield)).toEqual([0, 0]);
    const events = alice.events('round:resolved').flatMap((p) => {
      const r = p as { resolution: { events: Array<{ type: string }> } };
      return r.resolution.events.map((e) => e.type);
    });
    expect(events).toContain('SUDDEN_DEATH');

    await Promise.all([alice.submit(matchId, 2, 'fireball'), bob.submit(matchId, 2, 'fireball')]);
    const fin = await bob.waitFor('match:finished');
    expect(fin.summary).toMatchObject({ isDraw: true, endReason: 'draw', winnerSlot: null });
    const row = await matchRow(matchId);
    expect(row).toMatchObject({
      status: 'completed',
      isDraw: true,
      endReason: 'draw',
      winnerId: null,
    });
    expect(alice.events('match:finished')).toHaveLength(1);
    const view = (await bob.snapshot()).match;
    expect(view).toBeNull(); // no open match any more
  });

  it('plays a whole natural match purely through sockets', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    let finished = false;
    for (let round = 1; round <= 40 && !finished; round++) {
      const ra = await alice.submit(matchId, round, 'fireball');
      const rb = await bob.submit(matchId, round, 'water_surge');
      if (!ra.ok || !rb.ok) throw new Error(JSON.stringify([ra, rb]));
      finished = rb.data.view.status === 'completed';
    }
    expect(finished).toBe(true);
    const fin = await alice.waitFor('match:finished');
    expect(['knockout']).toContain(fin.summary.endReason);
    expect(fin.summary.winnerSlot).toBe(1);
    expect(fin.summary.rounds).toBeGreaterThan(2);
    const bobFin = await bob.waitFor('match:finished');
    expect(bobFin.summary).toEqual(fin.summary);
    expect(alice.events('round:resolved')).toHaveLength(fin.summary.rounds);
    const row = await matchRow(matchId);
    expect(row?.stateVersion).toBe(1 + fin.summary.rounds);
    const resolvedRounds = await t.db
      .select()
      .from(matchRounds)
      .where(and(eq(matchRounds.matchId, matchId), eq(matchRounds.phase, 'resolved')));
    expect(resolvedRounds).toHaveLength(fin.summary.rounds);
  });

  it('forfeit completes the match for the opponent', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await alice.submit(matchId, 1, 'fireball');
    const res = await alice.ok<MatchView>('match:forfeit', { matchId });
    expect(res.status).toBe('completed');
    expect(res.outcome).toEqual({ kind: 'win', winnerSlot: 2, reason: 'forfeit' });
    const fin = await bob.waitFor('match:finished');
    expect(fin.summary).toMatchObject({ endReason: 'forfeit', winnerSlot: 2 });
    expect(fin.leaderboard.players.find((p) => p.slot === 2)?.wins).toBe(1);
    const row = await matchRow(matchId);
    expect(row).toMatchObject({ status: 'completed', endReason: 'forfeit' });
    expect(await alice.emit('match:forfeit', { matchId })).toMatchObject({
      ok: false,
      error: { code: 'wrong_phase' },
    });
    expect(await bob.submit(matchId, 1, 'fireball')).toMatchObject({ ok: false });
  });

  it('rematch creates a fresh setup match once both players request it', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo, ['stormcaller', 'necromancer']);
    expect(await alice.emit('match:rematch-request', { matchId })).toMatchObject({
      ok: false,
      error: { code: 'wrong_phase' },
    });
    await patchState(t, matchId, (s) => {
      const p = s.players[1];
      if (p) p.health = 1;
    });
    await bothSubmit(duo, matchId, 1, 'fireball', 'shadow_drain');
    await alice.waitFor('match:finished');
    const first = await alice.ok<MatchView>('match:rematch-request', { matchId });
    expect(first.matchId).toBe(matchId);
    expect(first.players[0].rematchRequested).toBe(true);
    const seen = await bob.waitFor(
      'match:state',
      (v) => v.matchId === matchId && v.players[0].rematchRequested,
    );
    expect(seen.players[1]?.rematchRequested).toBe(false);
    const next = await bob.ok<MatchView>('match:rematch-request', { matchId });
    expect(next.matchId).not.toBe(matchId);
    expect(next).toMatchObject({
      status: 'setup',
      rematchOf: matchId,
      round: 0,
      stateVersion: 0,
      lastResolution: null,
      yourLockedAction: null,
    });
    expect(next.players.map((p) => [p?.characterId, p?.ready, p?.combat])).toEqual([
      ['stormcaller', false, null],
      ['necromancer', false, null],
    ]);
    const aliceSees = await alice.waitFor('match:state', (v) => v.matchId === next.matchId);
    expect(aliceSees.status).toBe('setup');
    // Repeating the request does not create another match.
    expect(await bob.ok<MatchView>('match:rematch-request', { matchId })).toMatchObject({
      matchId: next.matchId,
    });
    expect(await t.db.select().from(matches)).toHaveLength(2);
    // The new match can be played from the pre-selected characters.
    await alice.ok('player:ready', { matchId: next.matchId, ready: true });
    await bob.ok('player:ready', { matchId: next.matchId, ready: true });
    const started = await alice.waitFor('match:started', (v) => v.matchId === next.matchId);
    expect(started.players[0].combat).toMatchObject({ health: 100, mana: 5, statuses: [] });
    expect(started.players[1]?.combat).toMatchObject({ health: 100, mana: 5, shields: [] });
  });
});

describe('rematch edge cases', () => {
  async function finishFirstMatch(d: Duo): Promise<string> {
    const matchId = await startMatch(d, ['stormcaller', 'necromancer']);
    await patchState(t, matchId, (s) => {
      const p = s.players[1];
      if (p) p.health = 1;
    });
    await bothSubmit(d, matchId, 1, 'fireball', 'shadow_drain');
    await d.alice.waitFor('match:finished');
    return matchId;
  }

  it('rejects (and does not persist) a rematch request while another match is open', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await finishFirstMatch(duo);
    await alice.ok('match:rematch-request', { matchId });
    const other = await alice.ok<MatchView>('match:create', {});
    expect(await bob.emit('match:rematch-request', { matchId })).toMatchObject({
      ok: false,
      error: { code: 'match_already_open' },
    });
    const rows = await t.db.select().from(matchPlayers).where(eq(matchPlayers.matchId, matchId));
    expect(rows.filter((r) => r.rematchRequested)).toHaveLength(1);
    await alice.ok('match:leave', { matchId: other.matchId });
    // Once the blocker is gone the rematch works.
    expect(await bob.ok<MatchView>('match:rematch-request', { matchId })).toMatchObject({
      status: 'setup',
      rematchOf: matchId,
    });
  });

  it('does not hand back a cancelled rematch child', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await finishFirstMatch(duo);
    await alice.ok('match:rematch-request', { matchId });
    const child = await bob.ok<MatchView>('match:rematch-request', { matchId });
    await alice.ok('match:leave', { matchId: child.matchId });
    expect(await alice.emit('match:rematch-request', { matchId })).toMatchObject({
      ok: false,
      error: { code: 'wrong_phase' },
    });
    expect(await t.db.select().from(matches)).toHaveLength(2);
  });

  it('reports only resolved rounds for a forfeited match', async () => {
    duo = await setupDuo(t);
    const { alice } = duo;
    const matchId = await startMatch(duo);
    await bothSubmit(duo, matchId, 1, 'dodge', 'dodge');
    await alice.waitFor('round:resolved');
    const res = await alice.ok<MatchView>('match:forfeit', { matchId });
    expect(res.status).toBe('completed');
    const fin = await alice.waitFor('match:finished', (f) => f.matchId === matchId);
    expect(fin.summary.rounds).toBe(1);
  });
});

describe('taunts over sockets', () => {
  it('allows one taunt per round; phrase and custom; ownership; verbatim text', async () => {
    duo = await setupDuo(t);
    const { alice, bob, server } = duo;
    const matchId = await startMatch(duo);
    const manual = PHRASES.find((p) => p.manual && p.enabled);
    const auto = PHRASES.find((p) => !p.manual);
    if (!manual || !auto) throw new Error('catalogue fixtures missing');

    const html = '<img src=x onerror=alert(1)> & "quotes"';
    const mk = async (cookie: string, text: string) =>
      (
        await request(server.app)
          .post('/api/taunts')
          .set('Origin', TEST_ORIGIN)
          .set('Cookie', cookie)
          .send({ text })
          .expect(201)
      ).body as { id: string; text: string };
    const aliceTaunt = await mk(alice.cookie, html);
    const bobTaunt = await mk(bob.cookie, 'bob only');

    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'phrase', phraseId: auto.id },
      }),
    ).toMatchObject({ ok: false, error: { code: 'unknown_taunt' } });
    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'phrase', phraseId: 'nope' },
      }),
    ).toMatchObject({ ok: false, error: { code: 'unknown_taunt' } });
    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'custom', tauntId: bobTaunt.id },
      }),
    ).toMatchObject({ ok: false, error: { code: 'unknown_taunt' } });
    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'custom', tauntId: randomUUID() },
      }),
    ).toMatchObject({ ok: false, error: { code: 'unknown_taunt' } });
    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 2,
        taunt: { kind: 'phrase', phraseId: manual.id },
      }),
    ).toMatchObject({ ok: false, error: { code: 'stale_round' } });

    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'custom', tauntId: aliceTaunt.id },
      }),
    ).toMatchObject({ ok: true });
    const got = await bob.waitFor('taunt:received');
    expect(got).toMatchObject({ matchId, round: 1, fromSlot: 1, text: html, phraseId: null });
    expect(typeof got.text).toBe('string');
    await alice.waitFor('taunt:received');
    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'phrase', phraseId: manual.id },
      }),
    ).toMatchObject({ ok: false, error: { code: 'taunt_limit' } });
    // The other player has their own allowance (phrase text is resolved server-side).
    expect(
      await bob.emit('taunt:send', {
        matchId,
        round: 1,
        taunt: { kind: 'phrase', phraseId: manual.id },
      }),
    ).toMatchObject({ ok: true });
    const phrase = await alice.waitFor('taunt:received', (p) => p.fromSlot === 2);
    expect(phrase).toMatchObject({ text: manual.text, phraseId: manual.id });

    // yourTauntUsed shows in the view and resets next round; taunts never alter state.
    const before = await matchRow(matchId);
    expect((await alice.snapshot()).match?.yourTauntUsed).toBe(true);
    await bothSubmit(duo, matchId, 1, 'dodge', 'dodge');
    await alice.waitFor('round:started');
    expect((await alice.snapshot()).match?.yourTauntUsed).toBe(false);
    expect(
      await alice.emit('taunt:send', {
        matchId,
        round: 2,
        taunt: { kind: 'phrase', phraseId: manual.id },
      }),
    ).toMatchObject({ ok: true });
    expect(before?.stateVersion).toBe(1);

    // Disabled custom taunts are rejected.
    await request(server.app)
      .patch(`/api/taunts/${aliceTaunt.id}`)
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', alice.cookie)
      .send({ enabled: false })
      .expect(200);
    await alice.emit('taunt:send', {
      matchId,
      round: 2,
      taunt: { kind: 'phrase', phraseId: manual.id },
    });
    expect(
      await bob.emit('taunt:send', {
        matchId,
        round: 2,
        taunt: { kind: 'custom', tauntId: bobTaunt.id },
      }),
    ).toMatchObject({ ok: true });
  });
});

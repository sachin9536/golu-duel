/** Rules 2.2.0 server behaviour: rules version, Overdrive flag, awards in the result view and history. */
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RULES_VERSION } from '@golu/combat-engine';
import type { MatchDetail, MatchSummary, MatchView } from '@golu/shared';
import { matches } from '../src/db/schema.js';
import { TEST_ORIGIN } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import { setupDuo, startMatch, type Duo } from './helpers/realtime.js';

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

/** Edits the stored engine state with a loose type (tests only). */
async function editState(matchId: string, edit: (s: Record<string, unknown>) => void) {
  const [row] = await t.db.select().from(matches).where(eq(matches.id, matchId));
  const state = row?.stateJson as Record<string, unknown>;
  edit(state);
  await t.db.update(matches).set({ stateJson: state }).where(eq(matches.id, matchId));
}
type LoosePlayer = { health: number; stats: Record<string, number> };
const players = (s: Record<string, unknown>) => s.players as LoosePlayer[];

describe('rules 2.2.0', () => {
  it('stores the rules version on new matches', async () => {
    duo = await setupDuo(t);
    const matchId = await startMatch(duo);
    const [row] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(RULES_VERSION).toBe('2.2.0');
    expect(row?.rulesVersion).toBe('2.2.0');
    expect((row?.stateJson as { rulesVersion: string }).rulesVersion).toBe('2.2.0');
    const view = (await duo.alice.snapshot()).match;
    expect(view?.rulesVersion).toBe('2.2.0');
    expect(view?.players[0].combat?.overdrive).toBe(false);
    expect(view?.awards).toEqual([]);
    expect(view?.matchStats).toBeNull();
  });

  it('flags Overdrive publicly at the start of the next round', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await editState(matchId, (s) => {
      const p = players(s)[0];
      if (p) p.health = 20;
    });
    await alice.submit(matchId, 1, 'stone_wall');
    await bob.submit(matchId, 1, 'stone_wall');
    const resolved = await alice.waitFor('round:resolved');
    expect(resolved.view.players[0].combat?.overdrive).toBe(true);
    expect(resolved.view.players[1]?.combat?.overdrive).toBe(false);
    // The next round's start events are part of the same resolution payload.
    expect(resolved.resolution.events.filter((e) => e.type === 'OVERDRIVE')).toMatchObject([
      { type: 'OVERDRIVE', player: 0, round: 2 },
    ]);
  });

  it('sends awards and stats with the final view, the match summary and history', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await editState(matchId, (s) => {
      const [p0, p1] = players(s);
      if (!p0 || !p1) return;
      p1.health = 1;
      p0.stats.correctGuesses = 3;
      p0.stats.minHealthReached = 10;
    });
    await alice.submit(matchId, 1, 'fireball');
    await bob.submit(matchId, 1, 'water_surge');
    const fin = await alice.waitFor('match:finished');
    const resolved = await alice.waitFor('round:resolved');
    const view: MatchView = resolved.view;
    expect(view.status).toBe('completed');
    expect(view.awards?.map((a) => a.id)).toEqual(['clutch_survivor', 'brain_read']);
    for (const a of view.awards ?? []) {
      expect(a).toMatchObject({ slot: 1 });
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.subtitle).toMatch(/\d/);
    }
    expect(view.matchStats?.[0]).toMatchObject({ correctGuesses: 3, minHealthReached: 10 });
    expect(view.matchStats?.[1]?.damageReceived).toBeGreaterThan(0);
    // The opponent sees the same result.
    expect((await bob.waitFor('round:resolved')).view.awards?.map((a) => a.id)).toEqual([
      'clutch_survivor',
      'brain_read',
    ]);
    expect(fin.summary.awards?.map((a) => a.id)).toEqual(['clutch_survivor', 'brain_read']);
    expect(fin.summary.players[0]?.stats).toMatchObject({ correctGuesses: 3 });

    const get = (path: string) =>
      request(duo!.server.app)
        .get(path)
        .set('Origin', TEST_ORIGIN)
        .set('Cookie', duo!.alice.cookie);
    const list = (await get('/api/matches').expect(200)).body as MatchSummary[];
    expect(list[0]?.awards?.map((a) => a.id)).toEqual(['clutch_survivor', 'brain_read']);
    const detail = (await get(`/api/matches/${matchId}`).expect(200)).body as MatchDetail;
    expect(detail.awards?.[0]).toMatchObject({ id: 'clutch_survivor', slot: 1 });
    expect(detail.players[1]?.stats?.damageReceived).toBeGreaterThan(0);
  });

  it('awards nothing for an even, quiet match', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    await editState(matchId, (s) => {
      const p = players(s)[1];
      if (p) p.health = 1;
    });
    await alice.submit(matchId, 1, 'fireball');
    await bob.submit(matchId, 1, 'water_surge');
    const resolved = await alice.waitFor('round:resolved');
    expect(resolved.view.status).toBe('completed');
    expect(resolved.view.awards).toEqual([]);
  });
});

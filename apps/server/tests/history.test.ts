import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LeaderboardView, MatchDetail, MatchSummary, MatchView } from '@golu/shared';
import type { CharacterId } from '@golu/combat-engine';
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

const get = (d: Duo, path: string, cookie: string = d.alice.cookie) =>
  request(d.server.app).get(path).set('Origin', TEST_ORIGIN).set('Cookie', cookie);

/** Plays one match to completion quickly. loser: 0 = alice loses, 1 = bob loses. */
async function finishMatch(
  d: Duo,
  chars: [CharacterId, CharacterId],
  how: 'alice' | 'bob' | 'draw' | 'alice_forfeits',
): Promise<string> {
  const matchId = await startMatch(d, chars);
  const wasFinished = d.alice.events('match:finished').length;
  if (how === 'alice_forfeits') {
    await d.alice.ok<MatchView>('match:forfeit', { matchId });
  } else {
    await patchState(t, matchId, (s) => {
      if (how === 'alice' || how === 'draw') {
        const p = s.players[1];
        if (p) p.health = 1;
      }
      if (how === 'bob' || how === 'draw') {
        const p = s.players[0];
        if (p) p.health = 1;
      }
    });
    const [a, b] =
      how === 'draw'
        ? (['fireball', 'fireball'] as const)
        : how === 'alice'
          ? (['fireball', 'water_surge'] as const)
          : (['water_surge', 'fireball'] as const);
    await Promise.all([d.alice.submit(matchId, 1, a), d.bob.submit(matchId, 1, b)]);
    if (how === 'draw') {
      // A first double knockout goes to sudden death; a second one is the draw.
      await d.alice.waitFor(
        'round:resolved',
        (p) => p.matchId === matchId && p.resolution.round === 1,
      );
      await Promise.all([d.alice.submit(matchId, 2, a), d.bob.submit(matchId, 2, b)]);
    }
  }
  await d.alice.waitFor('match:finished', (p) => p.matchId === matchId);
  expect(d.alice.events('match:finished').length).toBe(wasFinished + 1);
  await new Promise((r) => setTimeout(r, 5)); // distinct completed_at ordering
  return matchId;
}

describe('stats before any match', () => {
  it('lists both players with zeros and requires auth', async () => {
    duo = await setupDuo(t);
    await request(duo.server.app).get('/api/stats').expect(401);
    const res = await get(duo, '/api/stats').expect(200);
    const board = res.body as LeaderboardView;
    expect(board.totalCompletedMatches).toBe(0);
    expect(board.players).toHaveLength(2);
    for (const p of board.players) {
      expect(p).toMatchObject({
        wins: 0,
        losses: 0,
        draws: 0,
        totalMatches: 0,
        winPercentage: 0,
        longestWinStreak: 0,
        currentWinStreak: 0,
        totalDamageDealt: 0,
        favouriteCharacter: null,
        mostUsedSpecial: null,
      });
    }
    expect((await get(duo, '/api/matches').expect(200)).body).toEqual([]);
  });
});

describe('history, detail and stats', () => {
  it('reports completed matches newest first with paging, detail and leaderboard', async () => {
    duo = await setupDuo(t);
    const m1 = await finishMatch(duo, ['pyromancer', 'frost_witch'], 'alice');
    const m2 = await finishMatch(duo, ['pyromancer', 'stormcaller'], 'alice_forfeits');
    const m3 = await finishMatch(duo, ['necromancer', 'stormcaller'], 'draw');
    // An open match must not show up anywhere.
    const open = await duo.alice.ok<MatchView>('match:create', {});

    const list = (await get(duo, '/api/matches').expect(200)).body as MatchSummary[];
    expect(list.map((m) => m.matchId)).toEqual([m3, m2, m1]);
    expect(list[0]).toMatchObject({
      isDraw: true,
      endReason: 'draw',
      winnerSlot: null,
      status: 'completed',
    });
    expect(list[1]).toMatchObject({ endReason: 'forfeit', winnerSlot: 2 });
    expect(list[2]).toMatchObject({ endReason: 'knockout', winnerSlot: 1, rounds: 1 });
    expect(list[2]?.players.map((p) => p.characterId)).toEqual(['pyromancer', 'frost_witch']);
    expect(list[2]?.players[1]?.finalHealth).toBe(0);
    expect(list[2]?.durationSeconds).toBeGreaterThanOrEqual(0);

    const page = (await get(duo, '/api/matches?limit=1').expect(200)).body as MatchSummary[];
    expect(page.map((m) => m.matchId)).toEqual([m3]);
    const older = (
      await get(
        duo,
        `/api/matches?limit=5&before=${encodeURIComponent(list[0]?.completedAt ?? '')}`,
      ).expect(200)
    ).body as MatchSummary[];
    expect(older.map((m) => m.matchId)).toEqual([m2, m1]);
    await get(duo, '/api/matches?limit=0').expect(400);
    await get(duo, '/api/matches?limit=abc').expect(400);
    await get(duo, '/api/matches?before=yesterday').expect(400);
    await get(duo, '/api/matches?bogus=1').expect(400);

    const detail = (await get(duo, `/api/matches/${m1}`).expect(200)).body as MatchDetail;
    expect(detail.matchId).toBe(m1);
    expect(detail.roundLog).toHaveLength(1);
    expect(detail.roundLog[0]?.round).toBe(1);
    expect(detail.roundLog[0]?.events[0]?.type).toBe('ROUND_RESOLUTION_STARTED');
    expect(detail.roundLog[0]?.dialogue.map((d) => d.triggerEvent)).toContain('MATCH_WON');
    await get(duo, `/api/matches/${open.matchId}`).expect(404);
    await get(duo, '/api/matches/00000000-0000-4000-8000-000000000000').expect(404);
    await get(duo, '/api/matches/not-a-uuid').expect(400);
    await request(duo.server.app).get(`/api/matches/${m1}`).expect(401);

    const board = (await get(duo, '/api/stats', duo.bob.cookie).expect(200))
      .body as LeaderboardView;
    expect(board.totalCompletedMatches).toBe(3);
    const [a, b] = board.players;
    // alice: win, loss (forfeit), draw. bob: loss, win, draw.
    expect(a).toMatchObject({
      slot: 1,
      wins: 1,
      losses: 1,
      draws: 1,
      totalMatches: 3,
      winPercentage: 33.3,
      longestWinStreak: 1,
      currentWinStreak: 0,
      favouriteCharacter: 'pyromancer',
    });
    expect(b).toMatchObject({
      slot: 2,
      wins: 1,
      losses: 1,
      draws: 1,
      winPercentage: 33.3,
      favouriteCharacter: 'stormcaller',
    });
    expect(a?.totalDamageDealt).toBeGreaterThan(0);
    expect(a?.mostUsedSpecial).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { ActionId, CharacterId } from '@golu/combat-engine';
import { computeLeaderboard, type StatsMatch } from '../src/matches/stats.js';

const A = { userId: 'a', displayName: 'A', slot: 1 as const };
const B = { userId: 'b', displayName: 'B', slot: 2 as const };

let n = 0;
function match(
  winner: 'a' | 'b' | null,
  opts: {
    a?: CharacterId;
    b?: CharacterId;
    aActions?: Partial<Record<ActionId, number>>;
    bActions?: Partial<Record<ActionId, number>>;
    aDamage?: number;
    bDamage?: number;
  } = {},
): StatsMatch {
  n++;
  return {
    matchId: `m${String(n).padStart(3, '0')}`,
    completedAt: new Date(2026, 0, 1, 0, n),
    isDraw: winner === null,
    winnerUserId: winner,
    players: [
      {
        userId: 'a',
        characterId: opts.a ?? 'pyromancer',
        damageDealt: opts.aDamage ?? 10,
        actionCounts: opts.aActions ?? {},
      },
      {
        userId: 'b',
        characterId: opts.b ?? 'frost_witch',
        damageDealt: opts.bDamage ?? 5,
        actionCounts: opts.bActions ?? {},
      },
    ],
  };
}

describe('computeLeaderboard', () => {
  it('returns zeros for players without matches', () => {
    const board = computeLeaderboard([B, A], []);
    expect(board.totalCompletedMatches).toBe(0);
    expect(board.players.map((p) => p.slot)).toEqual([1, 2]);
    expect(board.players[0]).toMatchObject({
      totalMatches: 0,
      winPercentage: 0,
      favouriteCharacter: null,
      mostUsedSpecial: null,
    });
  });

  it('counts streaks chronologically; losses and draws break them', () => {
    // A: W W W L W W D W  -> longest 3, current 1
    const seq: Array<'a' | 'b' | null> = ['a', 'a', 'a', 'b', 'a', 'a', null, 'a'];
    const matches = seq.map((w) => match(w));
    const shuffled = [...matches].reverse(); // input order must not matter
    const [a, b] = computeLeaderboard([A, B], shuffled).players;
    expect(a).toMatchObject({
      wins: 6,
      losses: 1,
      draws: 1,
      totalMatches: 8,
      winPercentage: 75,
      longestWinStreak: 3,
      currentWinStreak: 1,
    });
    expect(b).toMatchObject({
      wins: 1,
      losses: 6,
      draws: 1,
      winPercentage: 12.5,
      longestWinStreak: 1,
      currentWinStreak: 0,
    });
  });

  it('rounds win percentage to one decimal', () => {
    const matches = [match('a'), match('b'), match('b')];
    expect(computeLeaderboard([A, B], matches).players[0]?.winPercentage).toBe(33.3);
    expect(computeLeaderboard([A, B], matches).players[1]?.winPercentage).toBe(66.7);
  });

  it('sums damage and picks the favourite character, ties going to the most recent', () => {
    const matches = [
      match('a', { a: 'pyromancer', aDamage: 20 }),
      match('b', { a: 'stormcaller', aDamage: 30 }),
      match('a', { a: 'pyromancer', aDamage: 1 }),
      match('a', { a: 'stormcaller', aDamage: 0 }),
    ];
    const a = computeLeaderboard([A, B], matches).players[0];
    expect(a?.totalDamageDealt).toBe(51);
    expect(a?.favouriteCharacter).toBe('stormcaller'); // 2 vs 2, stormcaller most recent
    const more = [...matches, match('a', { a: 'pyromancer' })];
    expect(computeLeaderboard([A, B], more).players[0]?.favouriteCharacter).toBe('pyromancer');
  });

  it('finds the most used special (golu specials + ultimate only)', () => {
    const matches = [
      match('a', { aActions: { fireball: 9, khushi_steal: 2, billi_summon: 1 } }),
      match('a', {
        aActions: { khushi_steal: 1, lallu_defence: 3, banka_yadav: 1 },
        bActions: { banka_yadav: 1 },
      }),
    ];
    const [a, b] = computeLeaderboard([A, B], matches).players;
    expect(a?.mostUsedSpecial).toBe('lallu_defence'); // khushi 3 vs lallu 3: tie -> catalogue order
    expect(b?.mostUsedSpecial).toBe('banka_yadav');
    expect(
      computeLeaderboard([A, B], [match('a', { aActions: { fireball: 5 } })]).players[0]
        ?.mostUsedSpecial,
    ).toBeNull();
  });
});

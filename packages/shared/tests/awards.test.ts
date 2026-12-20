import { ACTION_IDS } from '@golu/combat-engine';
import { describe, expect, it } from 'vitest';
import {
  ACTION_DISPLAY,
  AWARD_TITLES,
  BILLI_OUTCOME_DISPLAY,
  CAT_SKIN_DISPLAY,
  CLUTCH_HEALTH,
  COMBO_DISPLAY,
  PHRASES,
  STATUS_DISPLAY,
  computeAwards,
  type AwardStats,
} from '../src/index.js';

const blank = (over: Partial<AwardStats> = {}): AwardStats => ({
  damageDealt: 0,
  damageBlocked: 0,
  damageReflected: 0,
  manaStolen: 0,
  correctGuesses: 0,
  billiSummons: 0,
  defenceActionsPlayed: 0,
  minHealthReached: 100,
  overdriveRounds: 0,
  ...over,
});
const win0 = { kind: 'win', winner: 0 } as const;
const win1 = { kind: 'win', winner: 1 } as const;
const ids = (a: ReturnType<typeof computeAwards>): string[] => a.map((x) => x.id);

describe('computeAwards', () => {
  it('gives nothing for an empty or identical match', () => {
    expect(computeAwards([blank(), blank()], win0)).toEqual([]);
    expect(computeAwards([blank(), blank()], null)).toEqual([]);
    expect(
      computeAwards([blank({ correctGuesses: 2 }), blank({ correctGuesses: 2 })], { kind: 'draw' }),
    ).toEqual([]);
  });

  it('brain_read: most correct guesses wins, with the count in the subtitle; ties and zero give none', () => {
    const a = computeAwards([blank({ correctGuesses: 3 }), blank({ correctGuesses: 1 })], win1);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      id: 'brain_read',
      slot: 1,
      value: 3,
      title: AWARD_TITLES.brain_read,
    });
    expect(a[0]?.subtitle).toContain('3');
    expect(
      computeAwards([blank({ correctGuesses: 1 }), blank({ correctGuesses: 1 })], win0),
    ).toEqual([]);
    expect(ids(computeAwards([blank(), blank({ correctGuesses: 1 })], win0))).toEqual([
      'brain_read',
    ]);
    expect(computeAwards([blank(), blank({ correctGuesses: 1 })], win0)[0]?.slot).toBe(2);
  });

  it('biggest_scam: blocked + reflected + stolen, strictly greater', () => {
    const a = computeAwards(
      [
        blank({ damageBlocked: 10, damageReflected: 4, manaStolen: 2 }),
        blank({ damageBlocked: 15 }),
      ],
      win0,
    );
    expect(a[0]).toMatchObject({ id: 'biggest_scam', slot: 1, value: 16 });
    expect(a[0]?.subtitle).toContain('16');
    expect(
      computeAwards(
        [blank({ damageBlocked: 10 }), blank({ damageReflected: 6, manaStolen: 4 })],
        win0,
      ),
    ).toEqual([]);
  });

  it('savitas_favorite: most Savita Billi summons', () => {
    const a = computeAwards([blank({ billiSummons: 1 }), blank({ billiSummons: 3 })], win0);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      id: 'savitas_favorite',
      slot: 2,
      value: 3,
      title: "Savita Billi's Favorite",
    });
    expect(a[0]?.subtitle).toContain('3');
    expect(computeAwards([blank({ billiSummons: 2 }), blank({ billiSummons: 2 })], win0)).toEqual(
      [],
    );
  });

  it('zero_chill: most damage AND strictly fewer defence cards', () => {
    const a = computeAwards(
      [
        blank({ damageDealt: 80, defenceActionsPlayed: 1 }),
        blank({ damageDealt: 50, defenceActionsPlayed: 4 }),
      ],
      win0,
    );
    expect(a[0]).toMatchObject({ id: 'zero_chill', slot: 1, value: 80 });
    expect(a[0]?.subtitle).toContain('80');
    // most damage but not the fewest defence cards
    expect(
      computeAwards(
        [
          blank({ damageDealt: 80, defenceActionsPlayed: 4 }),
          blank({ damageDealt: 50, defenceActionsPlayed: 1 }),
        ],
        win0,
      ),
    ).toEqual([]);
    // tie on defence cards, tie on damage, or no damage at all
    expect(
      computeAwards(
        [
          blank({ damageDealt: 80, defenceActionsPlayed: 2 }),
          blank({ damageDealt: 50, defenceActionsPlayed: 2 }),
        ],
        win0,
      ),
    ).toEqual([]);
    expect(computeAwards([blank({ damageDealt: 50 }), blank({ damageDealt: 50 })], win0)).toEqual(
      [],
    );
    expect(computeAwards([blank(), blank({ defenceActionsPlayed: 3 })], win0)).toEqual([]);
  });

  it('clutch_survivor: the winner survived at <= 15 HP, or won after Overdrive; losers and draws never get it', () => {
    const low = computeAwards([blank({ minHealthReached: CLUTCH_HEALTH }), blank()], win0);
    expect(low[0]).toMatchObject({ id: 'clutch_survivor', slot: 1, value: 15 });
    expect(low[0]?.subtitle).toContain('15');
    expect(computeAwards([blank({ minHealthReached: 16 }), blank()], win0)).toEqual([]);
    const od = computeAwards([blank(), blank({ overdriveRounds: 2, minHealthReached: 20 })], win1);
    expect(od[0]).toMatchObject({ id: 'clutch_survivor', slot: 2, value: 2 });
    expect(od[0]?.subtitle).toContain('2');
    expect(computeAwards([blank({ minHealthReached: 3 }), blank()], win1)).toEqual([]);
    expect(computeAwards([blank({ minHealthReached: 3 }), blank()], { kind: 'draw' })).toEqual([]);
  });

  it('returns at most 3 awards in priority order', () => {
    const a = computeAwards(
      [
        blank({
          minHealthReached: 5,
          correctGuesses: 4,
          damageBlocked: 30,
          billiSummons: 2,
          damageDealt: 90,
          defenceActionsPlayed: 0,
        }),
        blank({ defenceActionsPlayed: 3, damageDealt: 10 }),
      ],
      win0,
    );
    expect(ids(a)).toEqual(['clutch_survivor', 'brain_read', 'biggest_scam']);
  });
});

describe('rules 2.2.0 display content', () => {
  it('uses Savita Billi in player-facing text but keeps the exact phrase and stable id', () => {
    expect(ACTION_DISPLAY.billi_summon.name).toBe('Savita Billi');
    expect(ACTION_DISPLAY.billi_summon.phrase).toBe('bbby billi dila do');
    expect(PHRASES.some((p) => p.text === 'bbby billi dila do')).toBe(true);
    expect(CAT_SKIN_DISPLAY.classic.name).toBe('Classic Savita Billi');
    for (const t of Object.values(BILLI_OUTCOME_DISPLAY)) expect(t).toContain('Savita Billi');
    expect(ACTION_DISPLAY.billi_summon.description).toContain('8 damage');
  });

  it('shows the uniform +5 combos and no old numbers', () => {
    for (const id of ['melt', 'shock', 'overload', 'shatter', 'steam'] as const) {
      expect(COMBO_DISPLAY[id].rule).toContain('+5');
    }
    const text = [
      ...ACTION_IDS.map((id) => ACTION_DISPLAY[id].description),
      ...Object.values(STATUS_DISPLAY).map((s) => s.description),
    ].join('\n');
    expect(text).not.toContain('25%');
    expect(text).not.toContain('+8 against Soaked');
    expect(ACTION_DISPLAY.fireball.description).toContain('+5 vs Frozen');
    expect(STATUS_DISPLAY.frozen.description).toContain('+5');
  });

  it('Decoy Spell text says the guess fails and the shield is gained', () => {
    const d = ACTION_DISPLAY.decoy_spell.description;
    expect(d).toContain('guess fails');
    expect(d).toContain('8 shield');
  });
});

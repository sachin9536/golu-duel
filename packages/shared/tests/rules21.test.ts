import { describe, expect, it } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import {
  ACTION_IDS,
  COMBOS,
  DEFAULT_SPELLBOOKS,
  DRAFT_POOL,
  HAZARD_CONFIG,
  HAZARD_IDS,
  HAZARDS,
} from '@golu/combat-engine';
import {
  COMBO_DISPLAY,
  DRAFT_DISPLAY_ORDER,
  DRAFT_SECTIONS,
  HAZARD_DISPLAY,
  HESITATE_DISPLAY,
  MATCH_MODE_ORDER,
  MODE_DISPLAY,
  PHRASES,
  PlayerReadySchema,
  MatchCreateSchema,
  SUDDEN_DEATH_DISPLAY,
  matchOptionsLabel,
  selectAutoDialogue,
} from '@golu/shared';

const matchId = '7f1f0d7c-3a4b-4c1e-9f5e-2b8a1c3d4e5f';

describe('rules 2.1.0 schemas', () => {
  it('match:create accepts no options, valid options and nothing else', () => {
    expect(MatchCreateSchema.safeParse({}).success).toBe(true);
    expect(
      MatchCreateSchema.safeParse({ options: { mode: 'quick', turnSeconds: 30 } }).success,
    ).toBe(true);
    expect(
      MatchCreateSchema.safeParse({ options: { mode: 'standard', turnSeconds: null } }).success,
    ).toBe(true);
    for (const bad of [
      { options: { mode: 'blitz', turnSeconds: null } },
      { options: { mode: 'quick', turnSeconds: 20 } },
      { options: { mode: 'quick' } },
      { options: { mode: 'quick', turnSeconds: 30, x: 1 } },
      { other: true },
    ]) {
      expect(MatchCreateSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('player:ready takes an optional loadout of exactly seven distinct pool actions', () => {
    const picks = DEFAULT_SPELLBOOKS.pyromancer;
    expect(PlayerReadySchema.safeParse({ matchId, ready: true }).success).toBe(true);
    expect(PlayerReadySchema.safeParse({ matchId, ready: true, loadout: picks }).success).toBe(
      true,
    );
    for (const loadout of [
      picks.slice(0, 6),
      [...picks, 'dodge'],
      [...picks.slice(0, 6), picks[0]],
      [...picks.slice(0, 6), 'banka_yadav'],
      [...picks.slice(0, 6), 'hesitate'],
    ]) {
      expect(PlayerReadySchema.safeParse({ matchId, ready: true, loadout }).success).toBe(false);
    }
  });
});

describe('rules 2.1.0 display content', () => {
  it('covers every hazard, mode and combo, tied to the engine config', () => {
    expect(Object.keys(HAZARD_DISPLAY).sort()).toEqual([...HAZARD_IDS].sort());
    for (const [arena, hazard] of Object.entries(HAZARDS)) {
      expect(HAZARD_DISPLAY[hazard].arenaId).toBe(arena);
    }
    expect(HAZARD_DISPLAY.eruption.effect).toContain(String(HAZARD_CONFIG.eruptionDamage));
    expect(COMBO_DISPLAY.overload.rule).toContain(`+${COMBOS.overload.bonus}`);
    expect(MATCH_MODE_ORDER.map((m) => MODE_DISPLAY[m].maxHealth)).toEqual([100, 60]);
    expect(matchOptionsLabel({ mode: 'quick', turnSeconds: 30 })).toBe('Quick Duel, 30s timer');
    expect(matchOptionsLabel({ mode: 'standard', turnSeconds: null })).toBe('Standard');
    expect(SUDDEN_DEATH_DISPLAY.banner).toBeTruthy();
    expect(HESITATE_DISPLAY.name).toBeTruthy();
  });

  it('orders the draft pool by category and covers each card once', () => {
    expect([...DRAFT_DISPLAY_ORDER].sort()).toEqual([...DRAFT_POOL].sort());
    expect(DRAFT_SECTIONS.length).toBeGreaterThan(1);
    expect(ACTION_IDS).toEqual(expect.arrayContaining([...DRAFT_DISPLAY_ORDER]));
  });
});

describe('rules 2.1.0 dialogue', () => {
  const lines = (events: CombatEvent[]) =>
    selectAutoDialogue(events).map((l) => [l.player, l.triggerEvent]);

  it('adds optional lines without touching the required phrases', () => {
    expect(PHRASES.filter((p) => p.required)).toHaveLength(9);
    expect(lines([{ type: 'SUDDEN_DEATH', round: 3 }])).toEqual([[1, 'SUDDEN_DEATH']]);
    expect(lines([{ type: 'HAZARD_WARNING', hazardId: 'eruption', onRound: 5 }])).toEqual([
      [1, 'HAZARD_WARNING'],
    ]);
    expect(
      lines([{ type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'overload', bonus: 4 }]),
    ).toEqual([[0, 'COMBO_TRIGGERED']]);
    expect(
      lines([{ type: 'ACTION_REVEALED', player: 1, actionId: 'hesitate', prediction: null }]),
    ).toEqual([[1, 'TURN_TIMEOUT']]);
  });
});

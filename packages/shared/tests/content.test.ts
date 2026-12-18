import { describe, expect, it } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import {
  ACTION_CATEGORIES,
  ACTION_IDS,
  ARENA_IDS,
  CHARACTER_IDS,
  PASSIVE_IDS,
  ROUND_EVENT_IDS,
  getActionCategory,
} from '@golu/combat-engine';
import {
  ACTION_DISPLAY,
  CHARACTER_DISPLAY,
  PHRASES,
  PHRASE_BY_ID,
  MANUAL_PHRASE_IDS,
  ARENA_DISPLAY,
  CAT_SKINS,
  CAT_SKIN_DISPLAY,
  CATEGORY_DISPLAY,
  PASSIVE_DISPLAY,
  ROUND_EVENT_DISPLAY,
  arenaIntroDialogue,
  roundEventTitle,
  selectAutoDialogue,
  type PhraseConfig,
} from '@golu/shared';

const REQUIRED_TEXTS = [
  'pagal wagal ho kya',
  'Banka Yadav Attack',
  'Lallu Defence Manipulator',
  'dosto ke sath hu, bahar hu',
  'beheni pagali hai tumhari',
  'shagun to ladki wala naam hai',
  'bbby billi dila do',
  'khushi bhut paise wali hai',
  'birthday bhul gya',
];

describe('phrase catalogue', () => {
  it('contains all nine required phrases exactly as supplied', () => {
    const allText = [
      ...PHRASES.map((p) => p.text),
      ...Object.values(ACTION_DISPLAY).flatMap((a) => [a.name, a.phrase ?? '']),
    ];
    for (const text of REQUIRED_TEXTS) expect(allText).toContain(text);
    expect(PHRASES.filter((p) => p.required)).toHaveLength(9);
  });

  it('has unique stable IDs', () => {
    expect(new Set(PHRASES.map((p) => p.id)).size).toBe(PHRASES.length);
    expect(PHRASE_BY_ID.get('beheni_pagali')?.triggerEvent).toBe('COUNTERSPELL_SUCCESS');
  });

  it('exposes manual taunts including the cosmetic-only phrases', () => {
    expect(MANUAL_PHRASE_IDS).toEqual(
      expect.arrayContaining(['pagal_wagal', 'shagun_naam', 'birthday_bhul_gya']),
    );
  });

  it('has display content for every action and character', () => {
    for (const id of ACTION_IDS) expect(ACTION_DISPLAY[id].name.length).toBeGreaterThan(0);
    for (const id of CHARACTER_IDS) expect(CHARACTER_DISPLAY[id].name.length).toBeGreaterThan(0);
    expect(ACTION_DISPLAY.banka_yadav.name).toBe('Banka Yadav Attack');
    expect(ACTION_DISPLAY.dodge.phrase).toBe('dosto ke sath hu, bahar hu');
  });
});

describe('selectAutoDialogue', () => {
  it('triggers the counter phrase after a successful counterspell', () => {
    const events: CombatEvent[] = [
      { type: 'ACTION_REVEALED', player: 0, actionId: 'counterspell', prediction: null },
      { type: 'ACTION_REVEALED', player: 1, actionId: 'fireball', prediction: null },
      {
        type: 'COUNTERSPELL_SUCCESS',
        player: 0,
        cancelledPlayer: 1,
        cancelledActionId: 'fireball',
      },
    ];
    const lines = selectAutoDialogue(events);
    expect(lines).toEqual([
      expect.objectContaining({
        player: 0,
        phraseId: 'beheni_pagali',
        text: 'beheni pagali hai tumhari',
      }),
    ]);
  });

  it('emits at most one line per player, choosing the highest priority', () => {
    const events: CombatEvent[] = [
      { type: 'ACTION_REVEALED', player: 0, actionId: 'banka_yadav', prediction: null },
      { type: 'ACTION_REVEALED', player: 1, actionId: 'dodge', prediction: null },
      { type: 'ATTACK_DODGED', attacker: 0, defender: 1, actionId: 'banka_yadav' },
    ];
    const lines = selectAutoDialogue(events);
    expect(lines.filter((l) => l.player === 0)).toHaveLength(1);
    expect(lines.find((l) => l.player === 0)?.phraseId).toBe('banka_yadav_attack');
    expect(lines.find((l) => l.player === 1)?.phraseId).toBe('dosto_bahar');
  });

  it('is deterministic and respects disabled phrases', () => {
    const events: CombatEvent[] = [
      {
        type: 'SHIELD_GAINED',
        player: 1,
        source: 'lallu_defence',
        amount: 25,
        requested: 25,
        expiresAfterRound: 2,
        shieldTotal: 25,
      },
    ];
    expect(selectAutoDialogue(events)).toEqual(selectAutoDialogue(events));
    const lines = selectAutoDialogue(events);
    expect(lines.map((l) => [l.player, l.phraseId])).toEqual([
      [0, 'arey_yaar_shield'],
      [1, 'lallu_defence'],
    ]);
    const disabled: PhraseConfig[] = PHRASES.map((p) =>
      p.id === 'arey_yaar_shield' ? { ...p, enabled: false } : p,
    );
    expect(selectAutoDialogue(events, disabled).map((l) => l.player)).toEqual([1]);
  });

  it('produces win/lose lines on match end', () => {
    const lines = selectAutoDialogue([
      { type: 'MATCH_ENDED', outcome: { kind: 'win', winner: 1 } },
    ]);
    expect(lines.map((l) => l.triggerEvent).sort()).toEqual(['MATCH_LOST', 'MATCH_WON']);
  });
});

describe('rules 2.0.0 display content', () => {
  it('covers every arena, event, passive, category and cat skin', () => {
    for (const id of ARENA_IDS) expect(ARENA_DISPLAY[id].modifiers.length).toBeGreaterThan(0);
    for (const id of ROUND_EVENT_IDS) expect(ROUND_EVENT_DISPLAY[id].description).not.toBe('');
    for (const id of PASSIVE_IDS) expect(PASSIVE_DISPLAY[id].rule).not.toBe('');
    for (const id of ACTION_CATEGORIES) expect(CATEGORY_DISPLAY[id].name).not.toBe('');
    for (const id of ACTION_IDS) expect(ACTION_DISPLAY[id].category).toBe(getActionCategory(id));
    expect(CAT_SKINS).toEqual(['classic', 'royal', 'shadow', 'fire', 'frost']);
    for (const s of CAT_SKINS) expect(CAT_SKIN_DISPLAY[s].name).not.toBe('');
    for (const id of CHARACTER_IDS) {
      expect(ACTION_DISPLAY[CHARACTER_DISPLAY[id].ultimateId].category).toBe('ultimate');
    }
  });

  it('titles a surge with its element', () => {
    expect(roundEventTitle({ id: 'elemental_surge', element: 'fire' })).toBe(
      'Elemental Surge: Fire',
    );
    expect(roundEventTitle({ id: 'mana_storm', element: null })).toBe('Mana Storm');
  });
});

describe('rules 2.0.0 dialogue', () => {
  const lines = (events: CombatEvent[]) =>
    selectAutoDialogue(events).map((l) => [l.player, l.triggerEvent]);

  it('reacts to predictions, bluffs, reflections and character ultimates', () => {
    expect(
      lines([
        {
          type: 'PREDICTION_RESOLVED',
          player: 0,
          predicted: 'attack',
          actual: 'attack',
          correct: true,
          foiledByDecoy: false,
          manaGained: 2,
          chargeGained: 10,
          readyOnRound: 2,
        },
        {
          type: 'PREDICTION_RESOLVED',
          player: 1,
          predicted: 'attack',
          actual: 'defence',
          correct: false,
          foiledByDecoy: false,
          manaGained: 0,
          chargeGained: 0,
          readyOnRound: 4,
        },
      ]),
    ).toEqual([
      [0, 'PREDICTION_CORRECT'],
      [1, 'PREDICTION_WRONG'],
    ]);
    expect(lines([{ type: 'DECOY_TRIGGERED', player: 1, foiledPlayer: 0 }])).toEqual([
      [1, 'DECOY_TRIGGERED'],
    ]);
    expect(
      lines([
        {
          type: 'FAKE_ULTIMATE_REVEALED',
          player: 0,
          punished: true,
          manaDrained: 2,
          manaGained: 2,
        },
      ]),
    ).toEqual([[0, 'FAKE_ULTIMATE_PUNISH']]);
    expect(
      lines([
        {
          type: 'FAKE_ULTIMATE_REVEALED',
          player: 0,
          punished: false,
          manaDrained: 0,
          manaGained: 0,
        },
      ]),
    ).toEqual([]);
    expect(
      lines([
        {
          type: 'SPELL_REFLECTED',
          player: 1,
          attacker: 0,
          reflectedActionId: 'fireball',
          damage: 9,
        },
      ]),
    ).toEqual([[1, 'SPELL_REFLECTED']]);
    expect(
      lines([{ type: 'ACTION_REVEALED', player: 0, actionId: 'inferno', prediction: null }]),
    ).toEqual([[0, 'CHARACTER_ULTIMATE_CAST']]);
  });

  it('banka still outranks the character-ultimate line and other lines', () => {
    const out = selectAutoDialogue([
      { type: 'ACTION_REVEALED', player: 0, actionId: 'banka_yadav', prediction: null },
    ]);
    expect(out.map((l) => l.phraseId)).toEqual(['banka_yadav_attack']);
  });

  it('announces a round event with one alternating speaker', () => {
    const ev = (round: number): CombatEvent => ({
      type: 'ROUND_EVENT',
      round,
      event: { id: 'chaos_round', element: null },
    });
    expect(lines([ev(3)])).toEqual([[1, 'ROUND_EVENT_ANNOUNCED']]);
    expect(lines([ev(6)])).toEqual([[0, 'ROUND_EVENT_ANNOUNCED']]);
  });

  it('detects a comeback: under 30 HP after dealing 20 or more', () => {
    const hit = (attacker: 0 | 1, healthDamage: number, healthAfter: number): CombatEvent => ({
      type: 'DAMAGE_DEALT',
      attacker,
      target: attacker === 0 ? 1 : 0,
      actionId: 'fireball',
      baseDamage: healthDamage,
      modifiers: [],
      totalDamage: healthDamage,
      absorbedByShield: 0,
      healthDamage,
      healthAfter,
    });
    // Player 0 dealt 22 and was hit down to 25.
    expect(lines([hit(1, 5, 25), hit(0, 22, 40)])).toEqual([[0, 'COMEBACK']]);
    // Healthy player dealing 22 is not a comeback.
    expect(lines([hit(0, 22, 40)])).toEqual([]);
    // Dealing only 19 is not enough.
    expect(lines([hit(1, 5, 25), hit(0, 19, 40)])).toEqual([]);
  });

  it('has an arena intro line and keeps the nine required phrases required', () => {
    expect(arenaIntroDialogue('storm_temple')?.triggerEvent).toBe('ARENA_INTRO');
    expect(PHRASES.filter((p) => p.required)).toHaveLength(9);
    for (const p of PHRASES) if (!p.required) expect(p.text).not.toMatch(/\s{2,}/);
  });
});

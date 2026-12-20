import { describe, expect, it } from 'vitest';
import type { CombatEvent, CombatEventType } from '@golu/combat-engine';
import { formatEvent, formatModifier } from '../src/ui/battle/formatEvent';

const names = ['Asha', 'Ravi'] as const;

/** One sample per event type; the Record type forces this list to stay exhaustive. */
const SAMPLES: Record<CombatEventType, CombatEvent> = {
  ROUND_RESOLUTION_STARTED: { type: 'ROUND_RESOLUTION_STARTED', round: 2 },
  ACTION_REVEALED: { type: 'ACTION_REVEALED', player: 0, actionId: 'fireball', prediction: null },
  MANA_SPENT: {
    type: 'MANA_SPENT',
    player: 0,
    actionId: 'fireball',
    amount: 2,
    predictionSurcharge: 0,
    manaAfter: 3,
  },
  ULTIMATE_SPENT: { type: 'ULTIMATE_SPENT', player: 1, actionId: 'banka_yadav', amount: 100 },
  SHIELD_GAINED: {
    type: 'SHIELD_GAINED',
    player: 0,
    source: 'lallu_defence',
    amount: 25,
    requested: 25,
    expiresAfterRound: 3,
    shieldTotal: 25,
  },
  DODGE_PREPARED: { type: 'DODGE_PREPARED', player: 1 },
  BILLI_SUMMONED: { type: 'BILLI_SUMMONED', player: 0, outcome: 'heal_8' },
  BILLI_GUARD_SET: { type: 'BILLI_GUARD_SET', player: 0 },
  COUNTERSPELL_SUCCESS: {
    type: 'COUNTERSPELL_SUCCESS',
    player: 1,
    cancelledPlayer: 0,
    cancelledActionId: 'lightning_bolt',
  },
  COUNTERSPELL_FIZZLED: { type: 'COUNTERSPELL_FIZZLED', player: 1 },
  ATTACK_DODGED: { type: 'ATTACK_DODGED', attacker: 0, defender: 1, actionId: 'ice_shard' },
  DODGE_WASTED: { type: 'DODGE_WASTED', player: 1 },
  DAMAGE_DEALT: {
    type: 'DAMAGE_DEALT',
    attacker: 0,
    target: 1,
    actionId: 'fireball',
    baseDamage: 18,
    modifiers: [
      { kind: 'percent', source: 'frozen_bonus', value: 0.25 },
      { kind: 'flat', source: 'rising_flames', value: 2 },
    ],
    totalDamage: 25,
    absorbedByShield: 10,
    healthDamage: 15,
    healthAfter: 85,
  },
  BILLI_GUARD_CONSUMED: { type: 'BILLI_GUARD_CONSUMED', player: 1, reducedBy: 6 },
  HEALED: {
    type: 'HEALED',
    player: 0,
    source: 'shadow_drain',
    requested: 5,
    amount: 3,
    reducedByCurse: true,
    healthAfter: 50,
  },
  ROUND_EVENT: { type: 'ROUND_EVENT', round: 3, event: { id: 'elemental_surge', element: 'fire' } },
  EVENT_EFFECT: {
    type: 'EVENT_EFFECT',
    event: 'mana_storm',
    player: 1,
    kind: 'mana',
    amount: 2,
    valueAfter: 7,
  },
  PREDICTION_RESOLVED: {
    type: 'PREDICTION_RESOLVED',
    player: 0,
    predicted: 'attack',
    actual: 'attack',
    correct: true,
    foiledByDecoy: false,
    manaGained: 2,
    chargeGained: 10,
    readyOnRound: 1,
  },
  DECOY_TRIGGERED: { type: 'DECOY_TRIGGERED', player: 1, foiledPlayer: 0 },
  FAKE_ULTIMATE_REVEALED: {
    type: 'FAKE_ULTIMATE_REVEALED',
    player: 0,
    punished: true,
    manaDrained: 2,
    manaGained: 2,
  },
  SPELL_REFLECTED: {
    type: 'SPELL_REFLECTED',
    player: 1,
    attacker: 0,
    reflectedActionId: 'fireball',
    damage: 9,
  },
  PASSIVE_TRIGGERED: {
    type: 'PASSIVE_TRIGGERED',
    player: 0,
    passive: 'rising_flames',
    effect: 'stack_gained',
    stacks: 2,
  },
  MANA_STOLEN: { type: 'MANA_STOLEN', thief: 0, victim: 1, amount: 2, gained: 2 },
  MANA_REFUNDED: { type: 'MANA_REFUNDED', player: 1, amount: 1, reason: 'shadow_mage_dodge' },
  STATUS_APPLIED: {
    type: 'STATUS_APPLIED',
    player: 1,
    status: 'frozen',
    expiresAfterRound: 3,
    refreshed: false,
    sourcePlayer: 0,
  },
  STATUS_REMOVED: { type: 'STATUS_REMOVED', player: 1, status: 'soaked', reason: 'consumed' },
  BURN_TICK: {
    type: 'BURN_TICK',
    player: 1,
    sourcePlayer: 0,
    damage: 3,
    absorbedByShield: 0,
    healthDamage: 3,
    healthAfter: 70,
  },
  SHIELD_EXPIRED: { type: 'SHIELD_EXPIRED', player: 0, source: 'stone_wall', amount: 4 },
  ULTIMATE_CHARGED: { type: 'ULTIMATE_CHARGED', player: 0, amount: 9, chargeAfter: 40 },
  ULTIMATE_READY: { type: 'ULTIMATE_READY', player: 0 },
  MATCH_ENDED: { type: 'MATCH_ENDED', outcome: { kind: 'win', winner: 1 } },
  ROUND_STARTED: { type: 'ROUND_STARTED', round: 3, manaGained: [2, 2] },
  OVERDRIVE: { type: 'OVERDRIVE', player: 0, manaGained: 1, manaAfter: 5, round: 3 },
  HAZARD_WARNING: { type: 'HAZARD_WARNING', hazardId: 'eruption', onRound: 5 },
  HAZARD_TRIGGERED: {
    type: 'HAZARD_TRIGGERED',
    hazardId: 'eruption',
    round: 5,
    effects: [
      {
        player: 0,
        damage: 8,
        absorbedByShield: 0,
        healthDamage: 8,
        healthAfter: 70,
        shieldGained: 0,
        status: null,
      },
      {
        player: 1,
        damage: 8,
        absorbedByShield: 3,
        healthDamage: 5,
        healthAfter: 60,
        shieldGained: 0,
        status: null,
      },
    ],
  },
  COMBO_TRIGGERED: { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'overload', bonus: 6 },
  SUDDEN_DEATH: { type: 'SUDDEN_DEATH', round: 7 },
};

describe('formatEvent', () => {
  it.each(Object.entries(SAMPLES))('formats %s', (_type, event) => {
    const line = formatEvent(event, names);
    expect(line.text.length).toBeGreaterThan(5);
    expect(line.text).not.toMatch(/undefined|NaN|\[object/);
  });

  it('explains damage modifiers and shield absorption', () => {
    const text = formatEvent(SAMPLES.DAMAGE_DEALT, names).text;
    expect(text).toContain('Asha');
    expect(text).toContain('Fireball');
    expect(text).toContain('+25% Frozen bonus');
    expect(text).toContain('+2 Rising Flames');
    expect(text).toContain('absorbed 10 by shield');
    expect(text).toContain('15 damage to health');
  });

  it('shows Billi guard as a minus', () => {
    expect(formatModifier({ kind: 'flat', source: 'billi_guard', value: -6 })).toBe(
      'Savita Billi guard −6',
    );
    expect(formatModifier({ kind: 'flat', source: 'billi_guard', value: 6 })).toBe(
      'Savita Billi guard −6',
    );
    expect(formatEvent(SAMPLES.BILLI_GUARD_CONSUMED, names).text).toContain(
      'Savita Billi guard −6',
    );
  });

  it('mentions Cursed when it halved a heal and marks bookkeeping lines minor', () => {
    expect(formatEvent(SAMPLES.HEALED, names).text).toContain('halved by Cursed');
    expect(formatEvent(SAMPLES.MANA_SPENT, names).minor).toBe(true);
    expect(formatEvent(SAMPLES.DAMAGE_DEALT, names).minor).toBe(false);
  });

  it('describes a win and a draw', () => {
    expect(formatEvent(SAMPLES.MATCH_ENDED, names).text).toBe('Ravi wins the match!');
    expect(formatEvent({ type: 'MATCH_ENDED', outcome: { kind: 'draw' } }, names).text).toContain(
      'draw',
    );
  });

  it('words the v2 events (prediction, bluffs, reflection, passives, round events)', () => {
    expect(formatEvent(SAMPLES.PREDICTION_RESOLVED, names).text).toBe(
      'Asha guessed Attack — correct! +2 mana, +10 charge',
    );
    const wrong = formatEvent(
      {
        ...(SAMPLES.PREDICTION_RESOLVED as Extract<CombatEvent, { type: 'PREDICTION_RESOLVED' }>),
        correct: false,
        actual: 'defence',
        readyOnRound: 4,
      },
      names,
    ).text;
    expect(wrong).toContain('it was Defence');
    expect(wrong).toContain('nothing lost');
    expect(wrong).not.toMatch(/round 4|off until/);
    expect(formatEvent(SAMPLES.DECOY_TRIGGERED, names).text).toContain('foiled Asha');
    expect(formatEvent(SAMPLES.FAKE_ULTIMATE_REVEALED, names).text).toContain('drained 2 mana');
    expect(formatEvent(SAMPLES.SPELL_REFLECTED, names).text).toContain('9 damage back');
    expect(formatEvent(SAMPLES.PASSIVE_TRIGGERED, names).text).toContain('Rising Flames');
    expect(formatEvent(SAMPLES.ROUND_EVENT, names).text).toContain('Elemental Surge: Fire');
    expect(formatEvent(SAMPLES.EVENT_EFFECT, names).text).toContain('Ravi gained 2 mana');
    expect(
      formatEvent({ ...SAMPLES.ACTION_REVEALED, prediction: 'utility' } as CombatEvent, names).text,
    ).toContain('guessed Utility');
  });
});

describe('rules 2.1 log lines', () => {
  it('words a timed-out player as hesitating, never as a card', () => {
    const line = formatEvent(
      { type: 'ACTION_REVEALED', player: 1, actionId: 'hesitate', prediction: null },
      names,
    );
    expect(line.text).toContain('Ravi');
    expect(line.text).toContain('hesitated');
    expect(line.minor).toBe(false);
  });

  it('words combos, hazards and sudden death', () => {
    expect(
      formatEvent(
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'shatter', bonus: 5 },
        names,
      ).text,
    ).toMatch(/Shatter.*Asha.*Ravi.*\+5/);
    expect(
      formatEvent({ type: 'HAZARD_TRIGGERED', hazardId: 'blizzard', round: 5, effects: [] }, names)
        .text,
    ).toContain('Blizzard');
    expect(formatEvent({ type: 'SUDDEN_DEATH', round: 6 }, names).text).toContain('Sudden Death');
  });
});

describe('rules 2.2 log lines', () => {
  it('words every combo with its flat +5 and the combo name', () => {
    for (const combo of ['melt', 'shock', 'overload', 'shatter', 'steam'] as const) {
      const text = formatEvent(
        { type: 'COMBO_TRIGGERED', attacker: 1, target: 0, combo, bonus: 5 },
        names,
      ).text;
      expect(text.toLowerCase()).toContain(combo);
      expect(text).toContain('+5');
    }
  });

  it('words the Savita Billi slash outcomes and still reads old events', () => {
    const base = { type: 'BILLI_SUMMONED', player: 0, outcome: 'heal_8' } as const;
    const landed = formatEvent(
      { ...base, baseDamage: 8, slash: 'landed', slashLanded: true, totalDamage: 8 },
      names,
    ).text;
    expect(landed).toContain('Savita Billi');
    expect(landed).toContain('slashes');
    expect(landed).toContain('8 damage');
    for (const slash of ['dodged', 'countered', 'reflected'] as const) {
      const text = formatEvent(
        { ...base, baseDamage: 8, slash, slashLanded: false, totalDamage: 0 },
        names,
      ).text;
      expect(text).toContain(slash);
    }
    const old = formatEvent(base, names).text;
    expect(old).toContain('heals 8');
    expect(old).not.toMatch(/slash|undefined/);
  });

  it('words Overdrive and no longer mentions a guess surcharge or lockout', () => {
    expect(formatEvent(SAMPLES.OVERDRIVE, names).text).toBe('Asha is in Overdrive (+1 mana)');
    const spent = formatEvent(
      {
        type: 'MANA_SPENT',
        player: 0,
        actionId: 'fireball',
        amount: 2,
        predictionSurcharge: 0,
        manaAfter: 3,
      },
      names,
    ).text;
    expect(spent).not.toMatch(/guess/);
  });
});

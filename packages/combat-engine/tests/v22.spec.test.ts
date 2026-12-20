/**
 * Rules 2.2.0 (COMBAT_RULES section 17): uniform +5 combos, Free Read, Overdrive, Savita Billi's
 * slash, the match stats behind awards, and the public damage preview.
 */
import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  ACTION_IDS,
  ARENA_IDS,
  BILLI_SLASH_DAMAGE,
  CHARACTER_IDS,
  COMBOS,
  COMBO_BONUS,
  LIMITS,
  OVERDRIVE,
  PREDICTION,
  RULES_VERSION,
  SURGE_ELEMENTS,
  createInitialState,
  createScriptedRandom,
  hasStatus,
  normalizeState,
  previewAttack,
  resolveRound,
  startNextRound,
  totalShield,
  validateAction,
} from '@golu/combat-engine';
import type {
  ActionCategory,
  ActionId,
  ArenaId,
  CharacterId,
  CombatEvent,
  CombatEventType,
  MatchState,
  PlayerIndex,
  PlayerState,
  RoundEvent,
  RoundResolution,
  StatusEffect,
  StatusId,
  SubmittedAction,
} from '@golu/combat-engine';

type Patch = Partial<Omit<PlayerState, 'index' | 'characterId'>>;

function mk(
  c0: CharacterId,
  c1: CharacterId,
  opts: {
    round?: number;
    arena?: ArenaId;
    event?: RoundEvent | null;
    p0?: Patch;
    p1?: Patch;
    mode?: 'standard' | 'quick';
  } = {},
): MatchState {
  const s = structuredClone(
    createInitialState([c0, c1], {
      arenaId: opts.arena ?? 'moonlit_plains',
      options: { mode: opts.mode ?? 'standard' },
    }),
  );
  s.round = opts.round ?? 1;
  s.roundEvent = opts.event ?? null;
  s.players[0] = { ...s.players[0], mana: 10, loadout: [...ACTION_IDS], ...opts.p0 };
  s.players[1] = { ...s.players[1], mana: 10, loadout: [...ACTION_IDS], ...opts.p1 };
  return s;
}
const st = (id: StatusId, source: PlayerIndex = 0): StatusEffect => ({
  id,
  appliedRound: 0,
  expiresAfterRound: 9,
  sourcePlayer: source,
});
const act = (actionId: ActionId, prediction?: ActionCategory | null): SubmittedAction =>
  prediction === undefined ? { actionId } : { actionId, prediction };
function res(
  state: MatchState,
  a0: ActionId | SubmittedAction,
  a1: ActionId | SubmittedAction,
  draws: number[] = [],
): RoundResolution {
  return resolveRound(
    state,
    [typeof a0 === 'string' ? act(a0) : a0, typeof a1 === 'string' ? act(a1) : a1],
    createScriptedRandom(draws),
  );
}
function evs<T extends CombatEventType>(
  r: { events: CombatEvent[] },
  type: T,
): Extract<CombatEvent, { type: T }>[] {
  return r.events.filter((e): e is Extract<CombatEvent, { type: T }> => e.type === type);
}
const dmg = (r: RoundResolution, attacker: PlayerIndex, id?: ActionId) =>
  evs(r, 'DAMAGE_DEALT').find(
    (e) => e.attacker === attacker && (id === undefined || e.actionId === id),
  );
const start = (s: MatchState, draws: number[] = []) =>
  startNextRound(s, createScriptedRandom(draws));

describe('rules version', () => {
  it('is 2.2.0 and new states carry it', () => {
    expect(RULES_VERSION).toBe('2.2.0');
    expect(mk('pyromancer', 'frost_witch').rulesVersion).toBe('2.2.0');
  });
});

describe('17.1 uniform +5 combos', () => {
  it('every combo is worth COMBO_BONUS = 5', () => {
    expect(COMBO_BONUS).toBe(5);
    for (const c of Object.values(COMBOS)) expect(c.bonus).toBe(5);
  });

  const cases: {
    name: string;
    combo: string;
    attacker: CharacterId;
    action: ActionId;
    status: StatusId;
    base: number;
    consumed: StatusId;
  }[] = [
    {
      name: 'Fireball vs Frozen',
      combo: 'melt',
      attacker: 'earth_guardian',
      action: 'fireball',
      status: 'frozen',
      base: 18,
      consumed: 'frozen',
    },
    {
      name: 'Lightning Bolt vs Soaked',
      combo: 'shock',
      attacker: 'earth_guardian',
      action: 'lightning_bolt',
      status: 'soaked',
      base: 20,
      consumed: 'soaked',
    },
    {
      name: 'Lightning Bolt vs Burning',
      combo: 'overload',
      attacker: 'earth_guardian',
      action: 'lightning_bolt',
      status: 'burning',
      base: 20,
      consumed: 'burning',
    },
    {
      name: 'Ice Shard vs Soaked',
      combo: 'shatter',
      attacker: 'earth_guardian',
      action: 'ice_shard',
      status: 'soaked',
      base: 14,
      consumed: 'soaked',
    },
    {
      name: 'Water Surge vs Burning',
      combo: 'steam',
      attacker: 'earth_guardian',
      action: 'water_surge',
      status: 'burning',
      base: 12,
      consumed: 'burning',
    },
  ];
  for (const c of cases) {
    it(`${c.name} (${c.combo}): +5 flat, event, status consumed`, () => {
      const s = mk(c.attacker, 'earth_guardian', { p1: { statuses: [st(c.status)] } });
      const r = res(s, c.action, 'decoy_spell');
      const hit = dmg(r, 0, c.action);
      expect(hit?.totalDamage).toBe(c.base + 5);
      expect(hit?.modifiers).toContainEqual({ kind: 'flat', source: 'combo', value: 5 });
      expect(hit?.modifiers.some((m) => m.kind === 'percent')).toBe(false);
      expect(evs(r, 'COMBO_TRIGGERED')).toEqual([
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: c.combo, bonus: 5 },
      ]);
      expect(hasStatus(r.state.players[1], c.consumed)).toBe(false);
    });
    it(`${c.name}: no combo when the hit is dodged or countered`, () => {
      const s = mk(c.attacker, 'earth_guardian', { p1: { statuses: [st(c.status)] } });
      for (const d of ['dodge', 'counterspell'] as const) {
        if (d === 'dodge' && c.status === 'frozen') continue; // Frozen cannot Dodge
        const r = res(s, c.action, d);
        expect(evs(r, 'COMBO_TRIGGERED')).toHaveLength(0);
        expect(hasStatus(r.state.players[1], c.consumed)).toBe(true);
      }
    });
  }

  it('Fireball vs Frozen is Fireball-only: Flame Burst gets no Melt', () => {
    const s = mk('pyromancer', 'earth_guardian', { p1: { statuses: [st('frozen')] } });
    const r = res(s, 'flame_burst', 'decoy_spell');
    expect(evs(r, 'COMBO_TRIGGERED')).toHaveLength(0);
    expect(dmg(r, 0)?.totalDamage).toBe(19);
  });

  it('Thunder God vs Soaked uses the uniform +5 (30 + 5)', () => {
    const s = mk('stormcaller', 'earth_guardian', {
      p0: { ultimateCharge: 100 },
      p1: { statuses: [st('soaked')] },
    });
    expect(dmg(res(s, 'thunder_god', 'decoy_spell'), 0)?.totalDamage).toBe(35);
  });

  it('Sunken Shrine keeps +2 on top of Shock: 20 + 5 + 2 = 27', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      arena: 'sunken_shrine',
      p1: { statuses: [st('soaked')] },
    });
    const hit = dmg(res(s, 'lightning_bolt', 'decoy_spell'), 0);
    expect(hit?.totalDamage).toBe(27);
    expect(hit?.modifiers).toContainEqual({ kind: 'flat', source: 'soaked_bonus', value: 2 });
  });

  it('Lightning vs Soaked and Burning triggers Shock and Overload together (+10)', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      p1: { statuses: [st('soaked'), st('burning')] },
    });
    const r = res(s, 'lightning_bolt', 'decoy_spell');
    expect(dmg(r, 0)?.totalDamage).toBe(30);
    expect(evs(r, 'COMBO_TRIGGERED').map((e) => e.combo)).toEqual(['shock', 'overload']);
    expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
    expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
  });
});

describe('17.2 Free Read', () => {
  it('config: free, +1 mana, +10 charge, no lockout', () => {
    expect(PREDICTION).toMatchObject({
      surcharge: 0,
      manaReward: 1,
      chargeReward: 10,
      lockoutRounds: 0,
    });
  });

  it('a prediction costs no extra mana, even with exactly the action cost', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { mana: 2 } });
    expect(validateAction(s, 0, act('dodge', 'attack')).ok).toBe(true);
    const r = res(s, act('dodge', 'attack'), 'decoy_spell');
    expect(evs(r, 'MANA_SPENT').find((e) => e.player === 0)).toMatchObject({
      amount: 2,
      predictionSurcharge: 0,
      manaAfter: 0,
    });
  });

  it('a correct guess: +1 mana, +10 charge, correct flag, stat counted', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), act('dodge', 'defence'), 'stone_wall');
    expect(r.state.players[0].mana).toBe(9); // 10 - 2 + 1
    expect(r.state.players[0].ultimateCharge).toBe(10);
    expect(r.state.players[0].stats.correctGuesses).toBe(1);
    expect(evs(r, 'PREDICTION_RESOLVED')[0]).toMatchObject({
      player: 0,
      correct: true,
      foiledByDecoy: false,
      manaGained: 1,
      chargeGained: 10,
    });
  });

  it('Magical Eclipse still doubles the prediction charge', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      event: { id: 'magical_eclipse', element: null },
    });
    const r = res(s, act('dodge', 'defence'), 'stone_wall');
    expect(r.state.players[0].ultimateCharge).toBe(20);
  });

  it('a wrong guess costs nothing extra and has no lockout', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('dodge', 'attack'), 'stone_wall');
    expect(r.state.players[0].mana).toBe(8); // 10 - 2
    expect(r.state.players[0].stats.correctGuesses).toBe(0);
    expect(evs(r, 'PREDICTION_RESOLVED')[0]).toMatchObject({ correct: false, manaGained: 0 });
    const next = start(r.state).state;
    expect(validateAction(next, 0, act('dodge', 'attack')).ok).toBe(true);
  });

  it('Decoy Spell makes even a right guess fail, grants its 8 shield, and has no lockout', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'decoy_spell', act('dodge', 'utility'));
    expect(evs(r, 'PREDICTION_RESOLVED')[0]).toMatchObject({
      player: 1,
      correct: false,
      foiledByDecoy: true,
      manaGained: 0,
    });
    expect(totalShield(r.state.players[0])).toBe(8);
    expect(r.state.players[1].mana).toBe(8);
    expect(r.state.players[1].stats.correctGuesses).toBe(0);
    expect(validateAction(start(r.state).state, 1, act('dodge', 'attack')).ok).toBe(true);
  });

  it('the mana reward is capped at 10', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, act('banka_yadav', 'defence'), 'stone_wall');
    expect(r.state.players[0].mana).toBe(10);
  });
});

describe('17.3 Overdrive', () => {
  it('config', () => {
    expect(OVERDRIVE).toEqual({ healthFraction: 0.25, bonusMana: 1 });
  });

  it('standard: at 25 HP or less a player gains +1 extra mana after the +2 regen', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      p0: { health: 25, mana: 4 },
      p1: { health: 26, mana: 4 },
    });
    const next = start(s);
    expect(next.state.players[0].mana).toBe(7);
    expect(next.state.players[1].mana).toBe(6);
    expect(next.state.players[0].overdrive).toBe(true);
    expect(next.state.players[1].overdrive).toBe(false);
    expect(evs(next, 'OVERDRIVE')).toEqual([
      { type: 'OVERDRIVE', player: 0, manaGained: 1, manaAfter: 7, round: 2 },
    ]);
    expect(next.state.players[0].stats.overdriveRounds).toBe(1);
  });

  it('quick: threshold is 15 of 60', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      mode: 'quick',
      p0: { health: 15, mana: 4 },
      p1: { health: 16, mana: 4 },
    });
    const next = start(s);
    expect(next.state.players[0].overdrive).toBe(true);
    expect(next.state.players[1].overdrive).toBe(false);
    expect(next.state.players[0].mana).toBe(7);
  });

  it('mana is capped at 10 and the event reports the actual gain', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      p0: { health: 10, mana: 9 },
      p1: { health: 10, mana: 10 },
    });
    const next = start(s);
    expect(next.state.players[0].mana).toBe(LIMITS.maxMana);
    expect(evs(next, 'OVERDRIVE').map((e) => [e.player, e.manaGained])).toEqual([
      [0, 0],
      [1, 0],
    ]);
    expect(next.state.players[0].overdrive).toBe(true);
  });

  it('triggers every round while low and the flag clears after healing', () => {
    let s = mk('earth_guardian', 'earth_guardian', { p0: { health: 20, mana: 0 } });
    s = start(s).state;
    expect(s.players[0].stats.overdriveRounds).toBe(1);
    s = structuredClone(s);
    s.players[0].health = 60;
    const n = start(s, [4]);
    expect(n.state.players[0].overdrive).toBe(false);
    expect(evs(n, 'OVERDRIVE')).toHaveLength(0);
  });

  it('ordering: ROUND_STARTED, OVERDRIVE, then the round event (Mana Storm applies after Overdrive)', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 2, p0: { health: 10, mana: 5 } });
    const next = start(s, [0]); // round 3 draws mana_storm
    const types = next.events.map((e) => e.type);
    expect(types.indexOf('ROUND_STARTED')).toBeLessThan(types.indexOf('OVERDRIVE'));
    expect(types.indexOf('OVERDRIVE')).toBeLessThan(types.indexOf('ROUND_EVENT'));
    expect(next.state.players[0].mana).toBe(10); // 5 + 2 + 1 + 2
    const nearState = structuredClone(s);
    nearState.players[0].mana = 7;
    const near = start(nearState, [0]);
    expect(near.state.players[0].mana).toBe(10); // 7 + 2 + 1 = 10 then the storm is capped
    expect(evs(near, 'EVENT_EFFECT').find((e) => e.player === 0)?.amount).toBe(0);
  });

  it('normalizeState upgrades a state without the flag or the new stats', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const legacy = structuredClone(s) as unknown as {
      rulesVersion: string;
      players: { overdrive?: boolean; stats: Record<string, unknown>; health: number }[];
    };
    legacy.rulesVersion = '2.1.0';
    for (const p of legacy.players) {
      delete p.overdrive;
      delete p.stats.damageBlocked;
      delete p.stats.minHealthReached;
      delete p.stats.overdriveRounds;
    }
    legacy.players[0]!.health = 42;
    const n = normalizeState(legacy as unknown as MatchState);
    expect(n.rulesVersion).toBe('2.2.0');
    expect(n.players[0].overdrive).toBe(false);
    expect(n.players[0].stats.minHealthReached).toBe(42);
    expect(n.players[0].stats.overdriveRounds).toBe(0);
    expect(n.players[0].stats.damageBlocked).toBe(0);
  });
});

describe('17.4 Savita Billi slash', () => {
  it('config: 3 mana, cooldown 4, 8 damage, counterable, dodgeable, reflectable, still utility', () => {
    const c = ACTIONS.billi_summon;
    expect(BILLI_SLASH_DAMAGE).toBe(8);
    expect(c).toMatchObject({
      manaCost: 3,
      cooldown: 4,
      baseDamage: 8,
      targetsOpponent: true,
      counterable: true,
      reflectable: true,
      category: 'utility',
    });
  });

  it('lands for 8 damage and still grants the heal boon (draw 0)', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { health: 50 } });
    const r = res(s, 'billi_summon', 'decoy_spell', [0]);
    expect(dmg(r, 0, 'billi_summon')?.totalDamage).toBe(8);
    expect(r.state.players[1].health).toBe(92);
    expect(r.state.players[0].health).toBe(58);
    expect(evs(r, 'BILLI_SUMMONED')).toEqual([
      {
        type: 'BILLI_SUMMONED',
        player: 0,
        outcome: 'heal_8',
        baseDamage: 8,
        slash: 'landed',
        slashLanded: true,
        totalDamage: 8,
      },
    ]);
    expect(r.randomDraws).toEqual([0]);
    expect(r.state.players[0].stats.billiSummons).toBe(1);
    expect(r.state.players[0].stats.billiHealing).toBe(8);
    expect(r.state.players[0].cooldowns.billi_summon).toBe(6);
  });

  it('shield boon (draw 1) protects the owner from the opponent attack in the same round', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'billi_summon', 'fireball', [1]);
    expect(dmg(r, 1)?.absorbedByShield).toBe(10);
    expect(dmg(r, 1)?.healthDamage).toBe(8);
  });

  it('guard boon (draw 2) reduces the opponent next direct attack by 6, and the guard also dulls a slash', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'billi_summon', 'fireball', [2]);
    expect(dmg(r, 1)?.totalDamage).toBe(12);
    const both = res(
      mk('earth_guardian', 'earth_guardian'),
      'billi_summon',
      'billi_summon',
      [2, 2],
    );
    expect(dmg(both, 0)?.totalDamage).toBe(2); // 8 - 6 guard set by the opponent's own summon this round
    expect(dmg(both, 1)?.totalDamage).toBe(2);
  });

  it('dodged: no damage, the boon still applies, event says dodged', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { health: 50 } });
    const r = res(s, 'billi_summon', 'dodge', [0]);
    expect(r.state.players[1].health).toBe(100);
    expect(r.state.players[0].health).toBe(58);
    expect(evs(r, 'BILLI_SUMMONED')[0]).toMatchObject({
      slash: 'dodged',
      slashLanded: false,
      totalDamage: 0,
    });
  });

  it('countered: no damage, the boon still applies, the counter is spent on it', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { health: 50 } });
    const r = res(s, 'billi_summon', 'counterspell', [0]);
    expect(r.state.players[1].health).toBe(100);
    expect(r.state.players[0].health).toBe(58);
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(1);
    expect(evs(r, 'BILLI_SUMMONED')[0]).toMatchObject({ slash: 'countered', slashLanded: false });
  });

  it('reflected: 50% of 8 = 4 comes back through shields, the boon still applies', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { health: 50 } });
    const r = res(s, 'billi_summon', 'spell_reflection', [0]);
    expect(evs(r, 'SPELL_REFLECTED')[0]).toMatchObject({
      reflectedActionId: 'billi_summon',
      damage: 4,
    });
    expect(r.state.players[0].health).toBe(54); // 50 - 4 + 8
    expect(r.state.players[1].health).toBe(100);
    expect(evs(r, 'BILLI_SUMMONED')[0]).toMatchObject({ slash: 'reflected', slashLanded: false });
    expect(r.state.players[1].stats.damageReflected).toBe(4);
  });

  it('shields absorb the slash like any attack', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'billi_summon', 'stone_wall', [0]);
    expect(dmg(r, 0)?.absorbedByShield).toBe(8);
    expect(r.state.players[1].health).toBe(100);
  });

  it('one RNG draw per summon regardless of the slash outcome (draw order unchanged)', () => {
    for (const d of ['dodge', 'counterspell', 'spell_reflection', 'decoy_spell'] as const) {
      expect(
        res(mk('earth_guardian', 'earth_guardian'), 'billi_summon', d, [1]).randomDraws,
      ).toEqual([1]);
    }
    const both = res(
      mk('earth_guardian', 'earth_guardian'),
      'billi_summon',
      'billi_summon',
      [0, 2],
    );
    expect(both.randomDraws).toEqual([0, 2]);
  });

  it('is counted as utility for prediction', () => {
    const r = res(
      mk('earth_guardian', 'earth_guardian'),
      'billi_summon',
      act('dodge', 'utility'),
      [0],
    );
    expect(evs(r, 'PREDICTION_RESOLVED')[0]).toMatchObject({ correct: true, actual: 'utility' });
  });
});

describe('17.5 stats behind awards', () => {
  it('tracks blocked damage from shields, dodges and counters, and defence cards played', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const shielded = res(s, 'fireball', 'stone_wall');
    expect(shielded.state.players[1].stats.damageBlocked).toBe(18); // Unbreakable Stone Wall shield
    expect(shielded.state.players[1].stats.defenceActionsPlayed).toBe(1);
    const dodged = res(s, 'fireball', 'dodge');
    expect(dodged.state.players[1].stats.damageBlocked).toBe(18);
    const countered = res(s, 'lightning_bolt', 'counterspell');
    expect(countered.state.players[1].stats.damageBlocked).toBe(20);
    const reflected = res(s, 'fireball', 'spell_reflection');
    expect(reflected.state.players[1].stats.damageBlocked).toBe(18);
    expect(reflected.state.players[1].stats.damageReflected).toBe(9);
    expect(reflected.state.players[0].stats.damageBlocked).toBe(0);
  });

  it('tracks minimum health and mana stolen', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'fireball', 'khushi_steal');
    expect(r.state.players[1].stats.minHealthReached).toBe(82);
    expect(r.state.players[1].stats.manaStolen).toBe(2);
    expect(r.state.players[0].stats.minHealthReached).toBe(94);
  });
});

describe('17.6 previewAttack', () => {
  it('returns null for non-attacks and describes combos, arena, event and guard bonuses', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      arena: 'storm_temple',
      event: { id: 'elemental_surge', element: 'lightning' },
      p1: { statuses: [st('burning')] },
    });
    expect(previewAttack(s, 0, 'stone_wall')).toBeNull();
    const p = previewAttack(s, 0, 'lightning_bolt');
    expect(p).toMatchObject({
      baseDamage: 20,
      damage: 32,
      combo: 'overload',
      comboLabel: 'Overload',
      comboBonus: 5,
      arenaBonus: 3,
      eventBonus: 4,
      guardReduction: 0,
    });
    expect(p?.consumes).toEqual(['burning']);
    const guarded = mk('earth_guardian', 'earth_guardian', { p1: { billiGuard: true } });
    expect(previewAttack(guarded, 0, 'fireball')).toMatchObject({ damage: 12, guardReduction: -6 });
    expect(previewAttack(mk('earth_guardian', 'earth_guardian'), 0, 'fireball')?.combo).toBeNull();
  });

  it('matches resolveRound exactly for a lone unmitigated hit (exhaustive sweep)', () => {
    const targetStatuses: StatusId[][] = [
      [],
      ['burning'],
      ['soaked'],
      ['frozen'],
      ['burning', 'soaked'],
      ['soaked', 'frozen'],
    ];
    const events: (RoundEvent | null)[] = [
      null,
      ...SURGE_ELEMENTS.map((element) => ({ id: 'elemental_surge' as const, element })),
      { id: 'mana_storm', element: null },
    ];
    let checked = 0;
    for (const c of CHARACTER_IDS) {
      for (const arena of ARENA_IDS) {
        for (const event of events) {
          for (const statuses of targetStatuses) {
            for (const stacks of [0, 3]) {
              const s = mk(c, 'earth_guardian', {
                round: 3,
                arena,
                event,
                p0: {
                  ultimateCharge: 100,
                  passive: {
                    stacks,
                    unbreakableUsed: false,
                    elusiveRound: stacks === 3 ? 3 : null,
                  },
                },
                p1: { statuses: statuses.map((id) => st(id)), billiGuard: stacks === 3 },
              });
              for (const id of ACTION_IDS) {
                const cfg = ACTIONS[id];
                if (!cfg.targetsOpponent) continue;
                if (cfg.signatureOf !== null && cfg.signatureOf !== c) continue;
                if (cfg.chargeCost > 0 && cfg.id !== 'banka_yadav' && cfg.signatureOf !== c)
                  continue;
                const preview = previewAttack(s, 0, id);
                const r = res(s, id, 'decoy_spell', [0]);
                expect(preview?.damage, `${c}/${arena}/${id}`).toBe(dmg(r, 0, id)?.totalDamage);
                checked++;
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });
});

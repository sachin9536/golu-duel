/**
 * Black-box, spec-derived tests. Every expected number is hand-calculated from
 * docs/COMBAT_RULES.md (incl. section 14). Notation: R = round, P0/P1 = player indices.
 */
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  ACTION_IDS,
  CHARACTER_IDS,
  CombatRuleError,
  createInitialState,
  createScriptedRandom,
  createSeededRandom,
  getActionAvailability,
  getStatus,
  hasStatus,
  resolveRound,
  startNextRound,
  totalShield,
  validateAction,
} from '@golu/combat-engine';
import type {
  ActionId,
  CharacterId,
  CombatEvent,
  CombatEventType,
  MatchState,
  PlayerIndex,
  PlayerState,
  RandomSource,
  RoundResolution,
  ShieldInstance,
  ShieldSource,
  StatusEffect,
  StatusId,
} from '@golu/combat-engine';

type Patch = Partial<Omit<PlayerState, 'index' | 'characterId'>>;

/** Builds a state at `round` with both players on 10 mana unless patched. */
function mk(
  c0: CharacterId,
  c1: CharacterId,
  opts: { round?: number; p0?: Patch; p1?: Patch } = {},
): MatchState {
  const s = structuredClone(createInitialState([c0, c1]));
  s.round = opts.round ?? 1;
  // Legacy tests exercise every action, so the helper state carries an unrestricted hand (2.1 §16.2).
  s.players[0] = { ...s.players[0], mana: 10, loadout: [...ACTION_IDS], ...opts.p0 };
  s.players[1] = { ...s.players[1], mana: 10, loadout: [...ACTION_IDS], ...opts.p1 };
  return s;
}

function status(
  id: StatusId,
  appliedRound: number,
  expiresAfterRound: number,
  sourcePlayer: PlayerIndex,
): StatusEffect {
  return { id, appliedRound, expiresAfterRound, sourcePlayer };
}
function shield(
  amount: number,
  expiresAfterRound: number,
  source: ShieldSource = 'stone_wall',
): ShieldInstance {
  return { amount, expiresAfterRound, source };
}
function res(
  state: MatchState,
  a0: ActionId,
  a1: ActionId,
  rng: RandomSource = createScriptedRandom([]),
): RoundResolution {
  return resolveRound(state, [{ actionId: a0 }, { actionId: a1 }], rng);
}
function evs<T extends CombatEventType>(
  r: { events: CombatEvent[] },
  type: T,
): Extract<CombatEvent, { type: T }>[] {
  return r.events.filter((e): e is Extract<CombatEvent, { type: T }> => e.type === type);
}
/**
 * v1-style round advance: +2 mana and nothing else. Round events (every 3rd round) are neutralised
 * so the v1 expectations below stay valid; v2 events are covered in v2.spec.test.ts.
 */
function next(state: MatchState): MatchState {
  const n = startNextRound(state, createSeededRandom('v1-next')).state;
  if (n.roundEvent === null) return n;
  return {
    ...n,
    roundEvent: null,
    players: state.players.map((p) => ({
      ...structuredClone(p),
      mana: Math.min(10, p.mana + 2),
    })) as [PlayerState, PlayerState],
  };
}
function rejection(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof CombatRuleError) return e.reason;
    throw e;
  }
  return 'no_error';
}

/** [action, character who owns it, mana, cooldown] straight from section 14.1. */
const TABLE: [ActionId, CharacterId, number, number][] = [
  ['fireball', 'stormcaller', 2, 0],
  ['water_surge', 'stormcaller', 2, 0],
  ['ice_shard', 'stormcaller', 2, 0],
  ['lightning_bolt', 'stormcaller', 3, 0],
  ['shadow_drain', 'stormcaller', 3, 0],
  ['stone_wall', 'stormcaller', 2, 1],
  ['dodge', 'stormcaller', 2, 0],
  ['counterspell', 'stormcaller', 3, 0],
  ['flame_burst', 'pyromancer', 4, 2],
  ['frost_prison', 'frost_witch', 3, 2],
  ['chain_spark', 'stormcaller', 4, 3],
  ['soul_siphon', 'necromancer', 4, 3],
  ['mountain_guard', 'earth_guardian', 3, 3],
  ['shadow_curse', 'shadow_mage', 3, 2],
  ['lallu_defence', 'stormcaller', 3, 3],
  ['billi_summon', 'stormcaller', 3, 4],
  ['khushi_steal', 'stormcaller', 2, 3],
];
const SIGNATURES: [ActionId, CharacterId][] = [
  ['flame_burst', 'pyromancer'],
  ['frost_prison', 'frost_witch'],
  ['chain_spark', 'stormcaller'],
  ['soul_siphon', 'necromancer'],
  ['mountain_guard', 'earth_guardian'],
  ['shadow_curse', 'shadow_mage'],
];
const COUNTERABLE: [ActionId, CharacterId][] = [
  ['fireball', 'stormcaller'],
  ['water_surge', 'stormcaller'],
  ['ice_shard', 'stormcaller'],
  ['lightning_bolt', 'stormcaller'],
  ['shadow_drain', 'stormcaller'],
  ['flame_burst', 'pyromancer'],
  ['frost_prison', 'frost_witch'],
  ['chain_spark', 'stormcaller'],
  ['soul_siphon', 'necromancer'],
  ['shadow_curse', 'shadow_mage'],
  ['khushi_steal', 'stormcaller'],
];

describe('section 1/2: initial state, lifecycle, hidden info', () => {
  it('starts with 100 health, 5 mana, no shield, 0 charge, round 1 planning', () => {
    const s = createInitialState(['pyromancer', 'frost_witch']);
    expect(s.round).toBe(1);
    expect(s.phase).toBe('planning');
    expect(s.outcome).toBeNull();
    for (const p of s.players) {
      expect(p.health).toBe(100);
      expect(p.mana).toBe(5);
      expect(totalShield(p)).toBe(0);
      expect(p.ultimateCharge).toBe(0);
      expect(p.statuses).toEqual([]);
    }
    expect(s.players[0].characterId).toBe('pyromancer');
    expect(s.players[1].characterId).toBe('frost_witch');
  });

  it('both players may pick the same character', () => {
    const s = createInitialState(['necromancer', 'necromancer']);
    expect(s.players[0].characterId).toBe(s.players[1].characterId);
  });

  it('state holds no pending actions; resolution emits ordered start + reveal events for both', () => {
    const s = mk('stormcaller', 'stormcaller');
    expect(JSON.stringify(s)).not.toContain('pending');
    const r = res(s, 'fireball', 'lightning_bolt');
    expect(r.events[0]).toEqual({ type: 'ROUND_RESOLUTION_STARTED', round: 1 });
    const reveals = evs(r, 'ACTION_REVEALED');
    expect(reveals).toEqual([
      { type: 'ACTION_REVEALED', player: 0, actionId: 'fireball', prediction: null },
      { type: 'ACTION_REVEALED', player: 1, actionId: 'lightning_bolt', prediction: null },
    ]);
  });

  it('a stale/duplicate submission is rejected: re-using a cooldown action in the same round state', () => {
    const s = mk('stormcaller', 'stormcaller');
    const r = res(s, 'stone_wall', 'dodge');
    // Same round number still (caller must advance); Stone Wall is now on cooldown until R3.
    expect(r.state.round).toBe(1);
    expect(rejection(() => res(r.state, 'stone_wall', 'dodge'))).toBe('on_cooldown');
  });

  it('resolving a finished match throws; startNextRound on finished throws', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { health: 5 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.phase).toBe('finished');
    expect(() => res(r.state, 'fireball', 'fireball')).toThrow(CombatRuleError);
    expect(() => startNextRound(r.state, createScriptedRandom([]))).toThrow(CombatRuleError);
    expect(validateAction(r.state, 0, { actionId: 'fireball' })).toEqual({
      ok: false,
      reason: 'match_finished',
    });
  });
});

describe('mana', () => {
  it('start 5, no regen in round 1, +2 from round 2', () => {
    const s0 = createInitialState(['stormcaller', 'stormcaller']);
    const r = res(s0, 'fireball', 'fireball');
    expect(r.state.players[0].mana).toBe(3); // 5 - 2
    expect(r.state.players[1].mana).toBe(3);
    const s1 = startNextRound(r.state, createScriptedRandom([]));
    expect(s1.state.round).toBe(2);
    expect(s1.state.players[0].mana).toBe(5); // 3 + 2
    expect(s1.events[0]?.type).toBe('ROUND_STARTED');
    expect(s1.events).toHaveLength(1);
  });

  it('regen is capped at 10', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { mana: 9 }, p1: { mana: 10 } });
    const n = next(s);
    expect(n.players[0].mana).toBe(10);
    expect(n.players[1].mana).toBe(10);
  });

  it('regen adds exactly 2 mid-range', () => {
    const n = next(mk('stormcaller', 'stormcaller', { p0: { mana: 4 }, p1: { mana: 0 } }));
    expect(n.players[0].mana).toBe(6);
    expect(n.players[1].mana).toBe(2);
  });

  it.each(TABLE)('%s costs its table mana (%s)', (action, character, cost) => {
    const s = mk(character, 'stormcaller');
    const r = res(s, action, 'dodge', createScriptedRandom([0]));
    // 10 - cost for the caster, regardless of being dodged
    expect(r.state.players[0].mana).toBe(10 - cost);
    const spent = evs(r, 'MANA_SPENT').find((e) => e.player === 0);
    expect(spent?.amount).toBe(cost);
  });

  it('rejects an unaffordable action but accepts an exactly-affordable one', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { mana: 1 }, p1: { mana: 2 } });
    expect(validateAction(s, 0, { actionId: 'fireball' })).toEqual({
      ok: false,
      reason: 'insufficient_mana',
    });
    expect(validateAction(s, 1, { actionId: 'fireball' })).toEqual({ ok: true });
    expect(rejection(() => res(s, 'fireball', 'fireball'))).toBe('insufficient_mana');
  });

  it('a fresh player on 5 mana can afford a 4-mana signature but not a 4-mana signature on 3', () => {
    const s = createInitialState(['pyromancer', 'pyromancer']);
    expect(validateAction(s, 0, { actionId: 'flame_burst' })).toEqual({ ok: true });
    const poor = mk('pyromancer', 'pyromancer', { p0: { mana: 3 } });
    expect(validateAction(poor, 0, { actionId: 'flame_burst' })).toEqual({
      ok: false,
      reason: 'insufficient_mana',
    });
  });
});

describe('section 5: shared spells', () => {
  // P1 plays fireball back so it never gets a free defensive effect; only P1's state is asserted.
  it('fireball: 18 damage, Burning (expires after R+2), 2 mana', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'fireball', 'fireball');
    expect(r.state.players[1].health).toBe(82);
    expect(getStatus(r.state.players[1], 'burning')).toMatchObject({
      expiresAfterRound: 3,
      sourcePlayer: 0,
    });
  });

  it('water surge: 12 damage, applies Soaked (R+1)', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'water_surge', 'fireball');
    expect(r.state.players[1].health).toBe(88);
    expect(getStatus(r.state.players[1], 'soaked')?.expiresAfterRound).toBe(2);
  });

  it('ice shard: 14 damage, applies Frozen (R+1)', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'ice_shard', 'fireball');
    expect(r.state.players[1].health).toBe(86);
    expect(getStatus(r.state.players[1], 'frozen')?.expiresAfterRound).toBe(2);
  });

  it('lightning bolt: 20 damage without Soaked, 3 mana', () => {
    const r = res(mk('frost_witch', 'stormcaller'), 'lightning_bolt', 'fireball');
    expect(r.state.players[1].health).toBe(80);
    expect(r.state.players[0].mana).toBe(7);
  });

  it('shadow drain: 12 damage and heals 5 (P0 90 -> 95)', () => {
    const r = res(
      mk('frost_witch', 'stormcaller', { p0: { health: 90 } }),
      'shadow_drain',
      'dodge',
    );
    // dodged -> no heal; use a non-dodging opponent below
    expect(r.state.players[0].health).toBe(90);
    const r2 = res(
      mk('frost_witch', 'stormcaller', { p0: { health: 90 } }),
      'shadow_drain',
      'fireball',
    );
    // P0: 90 - 18 (opp fireball) + 5 = 77
    expect(r2.state.players[1].health).toBe(88);
    expect(r2.state.players[0].health).toBe(77);
  });

  it('stone wall: 16 shield through R+1, cooldown readyOnRound = R+1+1', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'stone_wall', 'dodge');
    expect(r.state.players[0].shields).toEqual([
      { amount: 16, expiresAfterRound: 2, source: 'stone_wall' },
    ]);
    expect(r.state.players[0].cooldowns.stone_wall).toBe(3);
  });

  it('stone wall protects in the round it is cast (defensive setup precedes damage)', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'stone_wall', 'fireball');
    // 18 vs shield 16 -> 2 health damage
    expect(r.state.players[0].health).toBe(98);
    expect(totalShield(r.state.players[0])).toBe(0);
  });

  it('damage is never negative / water surge 12 vs full shield leaves health untouched', () => {
    const r = res(
      mk('stormcaller', 'stormcaller', { p1: { shields: [shield(30, 5)] } }),
      'water_surge',
      'dodge',
    );
    // dodged anyway; resolve non-dodge below
    expect(r.state.players[1].health).toBe(100);
    const r2 = res(
      mk('stormcaller', 'stormcaller', { p1: { shields: [shield(30, 5)] } }),
      'water_surge',
      'counterspell',
    );
    expect(r2.state.players[1].health).toBe(100);
    expect(totalShield(r2.state.players[1])).toBe(30);
  });
});

describe('dodge', () => {
  it.each(COUNTERABLE)(
    'dodge avoids %s entirely (no damage, status, heal or steal)',
    (action, character) => {
      const s = mk(character, 'stormcaller', { p0: { health: 90 } });
      const r = res(s, action, 'dodge');
      const [p0, p1] = r.state.players;
      expect(p1.health).toBe(100);
      expect(p1.statuses).toEqual([]);
      expect(p0.health).toBe(90); // drain/siphon heal is conditional on hitting
      expect(p1.mana).toBe(8); // 10 - 2 dodge, nothing stolen
      expect(evs(r, 'ATTACK_DODGED')).toHaveLength(1);
      const cd = TABLE.find((t) => t[0] === action)![3];
      if (cd > 0) expect(p0.cooldowns[action]).toBe(1 + cd + 1);
    },
  );

  it('a dodged water surge still cleanses the caster (section 14.2)', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p0: { statuses: [status('burning', 1, 3, 1)] },
    });
    const r = res(s, 'water_surge', 'dodge');
    expect(hasStatus(r.state.players[0], 'burning')).toBe(false);
    expect(r.state.players[0].health).toBe(100); // cleansed Burning does not tick
    expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
  });

  it('dodge against a non-attack is wasted but mana is spent', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'stone_wall', 'dodge');
    expect(evs(r, 'DODGE_WASTED')).toEqual([{ type: 'DODGE_WASTED', player: 1 }]);
    expect(r.state.players[1].mana).toBe(8);
    expect(r.state.players[0].shields).toHaveLength(1);
  });

  it('dodge does not avoid Burning ticks (two ticks of 3)', () => {
    let s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('burning', 1, 3, 0)] },
    });
    // R2: P0 fireball is dodged, tick at end of R2 still hits: 100 - 3
    let r = res(s, 'fireball', 'dodge');
    expect(r.state.players[1].health).toBe(97);
    s = next(r.state);
    r = res(s, 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(94);
    expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
  });

  it('dodge is ineligible vs counterspell/defences too (wasted)', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'counterspell', 'dodge');
    expect(evs(r, 'DODGE_WASTED')).toHaveLength(1);
  });
});

describe('counterspell', () => {
  it.each(COUNTERABLE)(
    'counters %s: cancelled entirely, mana spent, cooldown started',
    (action, character) => {
      const s = mk(character, 'stormcaller', { p0: { health: 90 } });
      const r = res(s, action, 'counterspell');
      const [p0, p1] = r.state.players;
      expect(p1.health).toBe(100);
      expect(p1.statuses).toEqual([]);
      expect(p0.health).toBe(90);
      const cost = TABLE.find((t) => t[0] === action)![2];
      const cd = TABLE.find((t) => t[0] === action)![3];
      expect(p0.mana).toBe(10 - cost);
      expect(p1.mana).toBe(7);
      if (cd > 0) expect(p0.cooldowns[action]).toBe(1 + cd + 1);
      expect(evs(r, 'COUNTERSPELL_SUCCESS')).toEqual([
        { type: 'COUNTERSPELL_SUCCESS', player: 1, cancelledPlayer: 0, cancelledActionId: action },
      ]);
    },
  );

  it('a countered water surge does not cleanse Burning (burn still ticks)', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p0: { statuses: [status('burning', 1, 3, 1)] },
    });
    const r = res(s, 'water_surge', 'counterspell');
    expect(hasStatus(r.state.players[0], 'burning')).toBe(true);
    expect(r.state.players[0].health).toBe(97);
  });

  it('counterspell fails against Banka Yadav Attack (36 damage lands)', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'banka_yadav', 'counterspell');
    expect(r.state.players[1].health).toBe(64);
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(0);
    expect(r.state.players[1].mana).toBe(7);
  });

  it('counterspell vs shield fizzles: shield still granted, mana spent', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'stone_wall', 'counterspell');
    expect(totalShield(r.state.players[0])).toBe(16);
    expect(r.state.players[1].mana).toBe(7);
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(0);
    expect(evs(r, 'COUNTERSPELL_FIZZLED')).toHaveLength(1);
  });

  it('two counterspells simply spend mana', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'counterspell', 'counterspell');
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[1].mana).toBe(7);
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(0);
  });

  it('counterspell with no incoming action still spends 3 mana', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'counterspell', 'dodge');
    expect(r.state.players[0].mana).toBe(7);
  });

  it('mutual fireball + counterspell: only the targeted counter happens, both cancel nothing else', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'fireball', 'fireball');
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(0);
  });
});

describe('shields', () => {
  it('absorb before health; absorbed part is excluded from ultimate charge', () => {
    // P1 shield 11, takes fireball 18 -> 11 absorbed, 7 health. P0 takes P1 fireball 18 -> 18 health.
    // Charge each: floor(7/2) + floor(18/2) = 3 + 9 = 12.
    const s = mk('stormcaller', 'stormcaller', { p1: { shields: [shield(11, 5)] } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[1].health).toBe(93);
    expect(r.state.players[0].health).toBe(82);
    expect(r.state.players[0].ultimateCharge).toBe(12);
    expect(r.state.players[1].ultimateCharge).toBe(12);
    const dmg = evs(r, 'DAMAGE_DEALT').find((e) => e.target === 1);
    expect(dmg).toMatchObject({ totalDamage: 18, absorbedByShield: 11, healthDamage: 7 });
  });

  it('shield fully absorbing a hit gives no charge', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { shields: [shield(20, 5)] } });
    const r = res(s, 'fireball', 'counterspell'); // countered => nothing at all
    expect(r.state.players[1].ultimateCharge).toBe(0);
    const r2 = res(s, 'fireball', 'stone_wall'); // 20 + 16 shield vs 18
    expect(r2.state.players[1].health).toBe(100);
    expect(r2.state.players[0].ultimateCharge).toBe(0);
    expect(r2.state.players[1].ultimateCharge).toBe(0);
  });

  it('cap 30 with truncation of the new instance', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { shields: [shield(20, 5)] } });
    const r = res(s, 'dodge', 'stone_wall');
    expect(totalShield(r.state.players[1])).toBe(30); // 20 + min(16, 10)
    const gained = evs(r, 'SHIELD_GAINED')[0];
    expect(gained).toMatchObject({ amount: 10, requested: 16, shieldTotal: 30 });
  });

  it('cap 30 with earth guardian stone wall (20) on top of 20', () => {
    const s = mk('stormcaller', 'earth_guardian', { p1: { shields: [shield(20, 5)] } });
    const r = res(s, 'dodge', 'stone_wall');
    expect(totalShield(r.state.players[1])).toBe(30);
  });

  it('absorbs from the soonest-expiring instance first', () => {
    // existing {10, exp 5}; new stone wall {16, exp 2}; fireball 18 hits soonest first:
    // 16 from the new instance, 2 from the old -> {8, exp 5} remains.
    const s = mk('stormcaller', 'stormcaller', { p1: { shields: [shield(10, 5)] } });
    const r = res(s, 'fireball', 'stone_wall');
    expect(r.state.players[1].health).toBe(100);
    expect(r.state.players[1].shields).toEqual([
      { amount: 8, expiresAfterRound: 5, source: 'stone_wall' },
    ]);
  });

  it('expires after round R+1 even if not depleted', () => {
    const r1 = res(mk('stormcaller', 'stormcaller'), 'stone_wall', 'dodge');
    expect(totalShield(r1.state.players[0])).toBe(16);
    const r2 = res(next(r1.state), 'dodge', 'dodge');
    expect(totalShield(r2.state.players[0])).toBe(0);
    expect(evs(r2, 'SHIELD_EXPIRED')).toEqual([
      { type: 'SHIELD_EXPIRED', player: 0, source: 'stone_wall', amount: 16 },
    ]);
  });

  it('still protects during round R+1', () => {
    const r1 = res(mk('stormcaller', 'stormcaller'), 'stone_wall', 'dodge');
    const r2 = res(next(r1.state), 'dodge', 'fireball'); // dodge dodges it; use lightning-free check below
    expect(r2.state.players[0].health).toBe(100);
    const s = mk('stormcaller', 'stormcaller', { round: 2, p0: { shields: [shield(16, 2)] } });
    const r3 = res(s, 'fireball', 'fireball');
    expect(r3.state.players[0].health).toBe(98); // 18 - 16
  });

  it('shield absorbs Burning ticks', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { shields: [shield(10, 5)], statuses: [status('burning', 1, 3, 0)] },
    });
    const r = res(s, 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(100);
    expect(totalShield(r.state.players[1])).toBe(7);
    expect(evs(r, 'BURN_TICK')[0]).toMatchObject({
      damage: 3,
      absorbedByShield: 3,
      healthDamage: 0,
    });
  });

  it.each([
    ['earth_guardian', 'stone_wall', 18, 2],
    ['stormcaller', 'stone_wall', 16, 2],
    ['earth_guardian', 'mountain_guard', 14, 2],
    ['stormcaller', 'lallu_defence', 20, 2],
  ] as [CharacterId, ActionId, number, number][])(
    '%s %s grants %i shield expiring after round %i',
    (c, a, amount, exp) => {
      const r = res(mk(c, 'stormcaller'), a, 'dodge');
      expect(r.state.players[0].shields).toHaveLength(1);
      expect(r.state.players[0].shields[0]).toMatchObject({ amount, expiresAfterRound: exp });
    },
  );

  it('cap truncation for lallu (25) on top of 20 existing -> 30 total', () => {
    const r = res(
      mk('stormcaller', 'stormcaller', { p0: { shields: [shield(20, 5)] } }),
      'lallu_defence',
      'dodge',
    );
    expect(totalShield(r.state.players[0])).toBe(30);
  });
});

describe('cooldowns (absolute readyOnRound = R + N + 1)', () => {
  it('stone wall used R3: rejected R4, ready R5', () => {
    const r = res(mk('stormcaller', 'stormcaller', { round: 3 }), 'stone_wall', 'dodge');
    const r4 = next(r.state);
    expect(validateAction(r4, 0, { actionId: 'stone_wall' })).toEqual({
      ok: false,
      reason: 'on_cooldown',
    });
    expect(rejection(() => res(r4, 'stone_wall', 'dodge'))).toBe('on_cooldown');
    const av = getActionAvailability(r4, 0).find((a) => a.actionId === 'stone_wall')!;
    expect(av.available).toBe(false);
    expect(av.readyOnRound).toBe(5);
    const r5 = next(res(r4, 'dodge', 'dodge').state);
    expect(r5.round).toBe(5);
    expect(validateAction(r5, 0, { actionId: 'stone_wall' })).toEqual({ ok: true });
  });

  it.each(TABLE.filter((t) => t[3] > 0))(
    '%s (%s) used R1 is ready exactly at round 1+cd+1',
    (action, character, _mana, cd) => {
      let s = res(mk(character, 'stormcaller'), action, 'dodge', createScriptedRandom([0])).state;
      for (let round = 2; round <= 2 + cd + 1; round++) {
        s = next(s);
        s.players[0] = { ...s.players[0], mana: 10 };
        const v = validateAction(s, 0, { actionId: action });
        if (round < 1 + cd + 1) expect(v).toEqual({ ok: false, reason: 'on_cooldown' });
        else expect(v).toEqual({ ok: true });
      }
    },
  );

  it('billi used R1: unavailable R2-R5, ready R6', () => {
    let s = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'dodge',
      createScriptedRandom([0]),
    ).state;
    expect(s.players[0].cooldowns.billi_summon).toBe(6);
    for (let round = 2; round <= 6; round++) {
      s = next(s);
      const ok = validateAction(s, 0, { actionId: 'billi_summon' }).ok;
      expect(ok).toBe(round === 6);
    }
  });

  it('zero-cooldown spells are usable again next round', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'fireball', 'dodge');
    expect(validateAction(next(r.state), 0, { actionId: 'fireball' })).toEqual({ ok: true });
  });

  it('cooldown is also started for countered/dodged actions', () => {
    const r = res(mk('stormcaller', 'stormcaller'), 'chain_spark', 'counterspell');
    expect(r.state.players[0].cooldowns.chain_spark).toBe(5);
    const r2 = res(mk('stormcaller', 'stormcaller'), 'khushi_steal', 'dodge');
    expect(r2.state.players[0].cooldowns.khushi_steal).toBe(5);
  });
});

describe('Burning', () => {
  it('does not tick on the application round; ticks exactly twice (end of R+1, R+2)', () => {
    let r = res(mk('stormcaller', 'stormcaller'), 'fireball', 'fireball');
    expect(r.state.players[1].health).toBe(82); // no tick on R1
    r = res(next(r.state), 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(79);
    r = res(next(r.state), 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(76);
    expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
    r = res(next(r.state), 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(76); // no third tick
    expect(evs(r, 'BURN_TICK')).toHaveLength(0);
  });

  it('refresh: pre-existing burn ticks that round, then resets to two future ticks, no stacking', () => {
    // R2: P0 fireballs P1 (already burning from R1). P1 18 + tick 3 -> 100 - 18 - 3 = 79.
    let s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('burning', 1, 3, 0)] },
    });
    let r = res(s, 'fireball', 'fireball');
    expect(r.state.players[1].health).toBe(79);
    expect(r.state.players[1].statuses.filter((x) => x.id === 'burning')).toHaveLength(1);
    expect(getStatus(r.state.players[1], 'burning')?.expiresAfterRound).toBe(4);
    s = next(r.state);
    r = res(s, 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(76);
    r = res(next(r.state), 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(73);
    expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
  });

  it('flame burst applies Burning with the same tick schedule', () => {
    let r = res(mk('pyromancer', 'stormcaller'), 'flame_burst', 'fireball');
    expect(r.state.players[1].health).toBe(81);
    r = res(next(r.state), 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(78);
  });

  it('water surge removes Burning from its caster (no tick that round)', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p0: { statuses: [status('burning', 1, 3, 1)] },
      p1: { health: 100 },
    });
    const r = res(s, 'water_surge', 'billi_summon', createScriptedRandom([0]));
    expect(hasStatus(r.state.players[0], 'burning')).toBe(false);
    expect(r.state.players[0].health).toBe(92); // no burn tick; Savita Billi's slash deals 8
    expect(getStatus(r.state.players[1], 'soaked')?.expiresAfterRound).toBe(3);
    expect(r.state.players[1].health).toBe(96); // 100 - 12 + 8
  });

  it('burning tick damage counts toward ultimate charge for the applier and target, aggregated per round', () => {
    // P1: burning, shield 11. P0 fireball 18 -> 11 absorbed, 7 health; tick 3 hits health (shield gone) => 10 health.
    // P0 receives 18 from P1's fireball. Charge = floor(10/2) + floor(18/2) = 5 + 9 = 14.
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { shields: [shield(11, 5)], statuses: [status('burning', 1, 3, 0)] },
    });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[1].health).toBe(90);
    expect(r.state.players[0].ultimateCharge).toBe(14);
    expect(r.state.players[1].ultimateCharge).toBe(14); // dealt 18 -> 9, received 10 -> 5
  });

  it('a pure burn tick of 3 gives floor(3/2)=1 charge', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('burning', 1, 3, 0)] },
    });
    const r = res(s, 'dodge', 'dodge');
    expect(r.state.players[0].ultimateCharge).toBe(1);
    expect(r.state.players[1].ultimateCharge).toBe(1);
  });
});

describe('Soaked / Lightning', () => {
  it('lightning vs Soaked = 25 (shared) and consumes Soaked; stormcaller = 25 too in v2 (old +2 passive removed)', () => {
    const s = mk('frost_witch', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('soaked', 1, 2, 0)] },
    });
    const r = res(s, 'lightning_bolt', 'dodge'); // dodged -> Soaked still there until expiry at end of R2? check below
    expect(r.state.players[1].health).toBe(100);
    const r2 = res(s, 'lightning_bolt', 'fireball');
    expect(r2.state.players[1].health).toBe(75); // 20 + 5
    expect(hasStatus(r2.state.players[1], 'soaked')).toBe(false);
    const sc = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('soaked', 1, 2, 0)] },
    });
    const r3 = res(sc, 'lightning_bolt', 'fireball');
    expect(r3.state.players[1].health).toBe(75); // 20 + 5 (v2: no +2 passive)
  });

  it('chain spark vs Soaked = 27 (no passive +2), vs not soaked = 22; consumes Soaked', () => {
    const sc = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('soaked', 1, 2, 0)] },
    });
    const r = res(sc, 'chain_spark', 'fireball');
    expect(r.state.players[1].health).toBe(73);
    expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
    const r2 = res(mk('stormcaller', 'stormcaller'), 'chain_spark', 'fireball');
    expect(r2.state.players[1].health).toBe(78);
    expect(r2.state.players[0].mana).toBe(6);
    expect(r2.state.players[0].cooldowns.chain_spark).toBe(5);
  });

  it('bonus applies exactly once across a real two-round sequence', () => {
    // R1: P0 water surge hits P1 (100 - 12 + 8 billi heal = 96) and Soaks.
    let r = res(
      mk('stormcaller', 'stormcaller'),
      'water_surge',
      'billi_summon',
      createScriptedRandom([0]),
    );
    expect(r.state.players[1].health).toBe(96);
    // R2: lightning 25 vs Soaked (v2: no +2 passive; Charge 0).  96 - 25 = 71
    r = res(next(r.state), 'lightning_bolt', 'fireball');
    expect(r.state.players[1].health).toBe(71);
    // R3: lightning again, no Soaked: 71 - 20 = 51
    r = res(next(r.state), 'lightning_bolt', 'fireball');
    expect(r.state.players[1].health).toBe(51);
  });

  it('Soaked expires at the end of the target next round if unused', () => {
    let r = res(
      mk('stormcaller', 'stormcaller'),
      'water_surge',
      'billi_summon',
      createScriptedRandom([0]),
    );
    expect(hasStatus(r.state.players[1], 'soaked')).toBe(true);
    r = res(next(r.state), 'dodge', 'dodge');
    expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
    expect(
      evs(r, 'STATUS_REMOVED').some(
        (e) => e.status === 'soaked' && e.player === 1 && e.reason === 'expired',
      ),
    ).toBe(true);
  });
});

describe('Frozen / Fireball', () => {
  it('normal Frozen blocks dodge validation in the next round only', () => {
    let r = res(mk('stormcaller', 'stormcaller'), 'ice_shard', 'fireball');
    const r2s = next(r.state);
    expect(validateAction(r2s, 1, { actionId: 'dodge' })).toEqual({
      ok: false,
      reason: 'frozen_cannot_dodge',
    });
    expect(rejection(() => res(r2s, 'fireball', 'dodge'))).toBe('frozen_cannot_dodge');
    // Frozen does not block attacks; Dodge for P0 (not frozen) is fine
    expect(validateAction(r2s, 0, { actionId: 'dodge' })).toEqual({ ok: true });
    r = res(r2s, 'dodge', 'fireball'); // P0's dodge avoids P1's fireball
    const r3s = next(r.state);
    expect(validateAction(r3s, 1, { actionId: 'dodge' })).toEqual({ ok: true });
  });

  it('frost witch Frozen lasts two rounds (R+1 and R+2), then clears', () => {
    let r = res(mk('frost_witch', 'stormcaller'), 'frost_prison', 'fireball');
    expect(r.state.players[1].health).toBe(90);
    expect(getStatus(r.state.players[1], 'frozen')?.expiresAfterRound).toBe(3);
    r = res(next(r.state), 'dodge', 'fireball');
    const s3 = next(r.state);
    expect(hasStatus(s3.players[1], 'frozen')).toBe(true);
    expect(validateAction(s3, 1, { actionId: 'dodge' })).toEqual({
      ok: false,
      reason: 'frozen_cannot_dodge',
    });
    r = res(s3, 'dodge', 'fireball');
    const s4 = next(r.state);
    expect(hasStatus(s4.players[1], 'frozen')).toBe(false);
    expect(validateAction(s4, 1, { actionId: 'dodge' })).toEqual({ ok: true });
  });

  it('frost witch ice shard also gives two-round Frozen', () => {
    const r = res(mk('frost_witch', 'stormcaller'), 'ice_shard', 'fireball');
    expect(getStatus(r.state.players[1], 'frozen')?.expiresAfterRound).toBe(3);
    expect(r.state.players[1].health).toBe(86);
  });

  it('fireball vs Frozen: 18 * 1.25 = 22.5 -> 23; pyromancer (v2: Heat 0, no +2) 23 too; removes Frozen', () => {
    const frozen = [status('frozen', 1, 2, 0)];
    const a = res(
      mk('stormcaller', 'stormcaller', { round: 2, p1: { statuses: frozen } }),
      'fireball',
      'fireball',
    );
    expect(a.state.players[1].health).toBe(77);
    expect(hasStatus(a.state.players[1], 'frozen')).toBe(false);
    const b = res(
      mk('pyromancer', 'stormcaller', { round: 2, p1: { statuses: frozen } }),
      'fireball',
      'fireball',
    );
    expect(b.state.players[1].health).toBe(77);
    expect(hasStatus(b.state.players[1], 'frozen')).toBe(false);
  });

  it('Fireball still removes a Frost Witch two-round Frozen', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('frozen', 1, 3, 0)] },
    });
    const r = res(s, 'fireball', 'fireball');
    expect(hasStatus(r.state.players[1], 'frozen')).toBe(false);
  });

  it('flame burst gets no Frozen bonus (only Fireball does)', () => {
    const s = mk('pyromancer', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('frozen', 1, 3, 0)] },
    });
    const r = res(s, 'flame_burst', 'fireball');
    expect(r.state.players[1].health).toBe(81);
    expect(hasStatus(r.state.players[1], 'frozen')).toBe(true);
  });

  it('a fresh Frozen does not boost a fireball in the same round (modifiers use start-of-round snapshot)', () => {
    // P0 ice shard on P1 while P1 fireballs P0: P0's own state unaffected, P1 health 86.
    const r = res(mk('stormcaller', 'stormcaller'), 'ice_shard', 'fireball');
    expect(r.state.players[0].health).toBe(82);
  });
});

describe('characters', () => {
  it('pyromancer: fireball 18 (v2: Heat starts at 0), flame burst 19 + Burning, cost 4, cooldown 2', () => {
    const a = res(mk('pyromancer', 'stormcaller'), 'fireball', 'fireball');
    expect(a.state.players[1].health).toBe(82);
    const b = res(mk('pyromancer', 'stormcaller'), 'flame_burst', 'fireball');
    expect(b.state.players[1].health).toBe(81);
    expect(hasStatus(b.state.players[1], 'burning')).toBe(true);
    expect(b.state.players[0].mana).toBe(6);
    expect(b.state.players[0].cooldowns.flame_burst).toBe(4);
  });

  it('frost witch: frost prison 10 damage + Frozen, cost 3, cooldown 2', () => {
    const r = res(mk('frost_witch', 'stormcaller'), 'frost_prison', 'fireball');
    expect(r.state.players[1].health).toBe(90);
    expect(hasStatus(r.state.players[1], 'frozen')).toBe(true);
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[0].cooldowns.frost_prison).toBe(4);
  });

  it('necromancer: shadow drain heals 5 (v2: no override); soul siphon 16 damage heals 6', () => {
    // P0 starts 50. P1 plays stone_wall? no: P1 fireball hits P0 for 18. P0 50 - 18 + 5 = 37.
    const a = res(
      mk('necromancer', 'stormcaller', { p0: { health: 50 } }),
      'shadow_drain',
      'fireball',
    );
    expect(a.state.players[0].health).toBe(37);
    expect(a.state.players[1].health).toBe(88);
    const b = res(
      mk('necromancer', 'stormcaller', { p0: { health: 50 } }),
      'soul_siphon',
      'fireball',
    );
    expect(b.state.players[0].health).toBe(38); // 50 - 18 + 6
    expect(b.state.players[1].health).toBe(84);
    expect(b.state.players[0].mana).toBe(6);
    expect(b.state.players[0].cooldowns.soul_siphon).toBe(5);
  });

  it('earth guardian: stone wall 18, mountain guard 14 (cost 3, cooldown 3)', () => {
    const a = res(mk('earth_guardian', 'stormcaller'), 'stone_wall', 'dodge');
    expect(totalShield(a.state.players[0])).toBe(18);
    const b = res(mk('earth_guardian', 'stormcaller'), 'mountain_guard', 'dodge');
    expect(totalShield(b.state.players[0])).toBe(14);
    expect(b.state.players[0].mana).toBe(7);
    expect(b.state.players[0].cooldowns.mountain_guard).toBe(5);
  });

  it('shadow mage: shadow curse 8 damage + Cursed (R+2), cost 3, cooldown 2', () => {
    const r = res(mk('shadow_mage', 'stormcaller'), 'shadow_curse', 'fireball');
    expect(r.state.players[1].health).toBe(92);
    expect(getStatus(r.state.players[1], 'cursed')?.expiresAfterRound).toBe(3);
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[0].cooldowns.shadow_curse).toBe(4);
  });

  it('shadow mage: every successful dodge refunds 1 mana (v2 Elusive Presence)', () => {
    let r = res(mk('stormcaller', 'shadow_mage'), 'fireball', 'dodge');
    expect(r.state.players[1].mana).toBe(9); // 10 - 2 + 1
    expect(evs(r, 'MANA_REFUNDED')).toEqual([
      { type: 'MANA_REFUNDED', player: 1, amount: 1, reason: 'shadow_mage_dodge' },
    ]);
    r = res(next(r.state), 'fireball', 'dodge'); // R2 mana: min(10, 9+2)=10 -> 8, +1 refund again
    expect(r.state.players[1].mana).toBe(9);
    expect(evs(r, 'MANA_REFUNDED')).toHaveLength(1);
  });

  it('shadow mage: a wasted dodge gives no refund and does not use up the passive', () => {
    let r = res(mk('stormcaller', 'shadow_mage'), 'stone_wall', 'dodge');
    expect(r.state.players[1].mana).toBe(8);
    expect(evs(r, 'MANA_REFUNDED')).toHaveLength(0);
    r = res(next(r.state), 'fireball', 'dodge'); // mana 10 -> 8 -> +1
    expect(r.state.players[1].mana).toBe(9);
  });

  it('shadow mage dodge is validated at 2 mana, other characters pay 2 too, no refund for them', () => {
    const s = mk('stormcaller', 'shadow_mage', { p1: { mana: 1 } });
    expect(validateAction(s, 1, { actionId: 'dodge' })).toEqual({
      ok: false,
      reason: 'insufficient_mana',
    });
    expect(
      validateAction({ ...s, players: [s.players[0], { ...s.players[1], mana: 2 }] }, 1, {
        actionId: 'dodge',
      }),
    ).toEqual({ ok: true });
    const r = res(mk('stormcaller', 'stormcaller'), 'fireball', 'dodge');
    expect(r.state.players[1].mana).toBe(8);
  });

  it.each(
    SIGNATURES.flatMap(([a, owner]) =>
      CHARACTER_IDS.filter((c) => c !== owner).map((c) => [a, c] as [ActionId, CharacterId]),
    ),
  )('signature %s is not usable by %s', (action, other) => {
    const s = mk(other, 'stormcaller');
    expect(validateAction(s, 0, { actionId: action })).toEqual({
      ok: false,
      reason: 'not_your_signature',
    });
    expect(rejection(() => res(s, action, 'dodge'))).toBe('not_your_signature');
    const av = getActionAvailability(s, 0).find((x) => x.actionId === action)!;
    expect(av.available).toBe(false);
  });

  it.each(SIGNATURES)('%s is available to its owner at either player index', (action, owner) => {
    const s = mk(owner, owner);
    expect(validateAction(s, 0, { actionId: action })).toEqual({ ok: true });
    expect(validateAction(s, 1, { actionId: action })).toEqual({ ok: true });
  });
});

describe('Cursed', () => {
  it('shadow curse: heal in the same round is NOT reduced; Cursed applied afterwards', () => {
    // P1 health 50: -8 damage then billi heal 8 => 50, heal not halved
    const s = mk('shadow_mage', 'stormcaller', { p1: { health: 50 } });
    const r = res(s, 'shadow_curse', 'billi_summon', createScriptedRandom([0]));
    expect(r.state.players[1].health).toBe(50);
    const heal = evs(r, 'HEALED').find((e) => e.player === 1)!;
    expect(heal.amount).toBe(8);
    expect(heal.reducedByCurse).toBe(false);
    expect(hasStatus(r.state.players[1], 'cursed')).toBe(true);
  });

  it.each([
    ['shadow_drain', 'stormcaller', 5, 3], // 5/2 = 2.5 -> 3
    ['shadow_drain', 'necromancer', 5, 3], // v2: no Necromancer override
    ['soul_siphon', 'necromancer', 6, 3], // 3
    ['billi_summon', 'stormcaller', 8, 4], // 4
  ] as [ActionId, CharacterId, number, number][])(
    'cursed halves %s heal %i -> %i (half up) and is removed',
    (action, c, req, got) => {
      const s = mk('stormcaller', c, {
        round: 2,
        p1: { health: 50, statuses: [status('cursed', 1, 3, 0)] },
      });
      // P0 stone wall (16) absorbs the 12/16 damage fully, so P1 health change is only the heal.
      const r = res(s, 'stone_wall', action, createScriptedRandom([0]));
      expect(r.state.players[1].health).toBe(50 + got);
      expect(hasStatus(r.state.players[1], 'cursed')).toBe(false);
      const heal = evs(r, 'HEALED').find((e) => e.player === 1)!;
      expect(heal).toMatchObject({ requested: req, amount: got, reducedByCurse: true });
    },
  );

  it('expires after two rounds if no heal happens', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { statuses: [status('cursed', 1, 3, 0)] },
    });
    let r = res(s, 'dodge', 'dodge');
    expect(hasStatus(r.state.players[1], 'cursed')).toBe(true);
    r = res(next(r.state), 'dodge', 'dodge');
    expect(hasStatus(r.state.players[1], 'cursed')).toBe(false);
  });

  it('only the next heal is reduced; later heals are full', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { health: 40, statuses: [status('cursed', 1, 3, 0)] },
    });
    let r = res(s, 'stone_wall', 'shadow_drain');
    expect(r.state.players[1].health).toBe(43);
    r = res(next(r.state), 'dodge', 'shadow_drain'); // dodged => no heal at all
    expect(r.state.players[1].health).toBe(43);
    r = res(next(r.state), 'stone_wall', 'shadow_drain'); // R4: stone wall ready (used R2 -> ready R4); 12 absorbed
    expect(r.state.players[1].health).toBe(48);
  });
});

describe('healing & lifesteal batch rules', () => {
  it('10 hp, -12, +5 = 3 and survives', () => {
    const s = mk('frost_witch', 'stormcaller', { p0: { health: 10 } });
    const r = res(s, 'shadow_drain', 'water_surge');
    expect(r.state.players[0].health).toBe(3);
    expect(r.state.phase).toBe('planning');
    expect(r.state.outcome).toBeNull();
  });

  it('heal insufficient to offset lethal damage still loses: 10 - 18 + 5 < 0 -> dead', () => {
    const s = mk('frost_witch', 'stormcaller', { p0: { health: 10 } });
    const r = res(s, 'shadow_drain', 'fireball');
    expect(r.state.players[0].health).toBe(0);
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 1 });
  });

  it('heal cannot exceed 100', () => {
    const s = mk('frost_witch', 'stormcaller', { p0: { health: 98 } });
    const r = res(s, 'shadow_drain', 'dodge'); // dodged: nothing. use stone wall opp to resolve:
    expect(r.state.players[0].health).toBe(98);
    const r2 = res(s, 'shadow_drain', 'stone_wall'); // 12 absorbed by 16 shield, still heals
    expect(r2.state.players[0].health).toBe(100);
  });

  it('shadow drain heals even when a shield absorbs all damage', () => {
    const s = mk('frost_witch', 'stormcaller', {
      p0: { health: 90 },
      p1: { shields: [shield(16, 5)] },
    });
    const r = res(s, 'shadow_drain', 'billi_summon', createScriptedRandom([0]));
    // heal 5: 90 -> 95, minus Savita Billi's 8 slash. P1 shield 16 absorbs all 12 -> 4 left.
    expect(r.state.players[0].health).toBe(87);
    expect(r.state.players[1].health).toBe(100);
    expect(totalShield(r.state.players[1])).toBe(4);
  });

  it('shadow drain heal does not happen when countered or dodged', () => {
    const s = mk('frost_witch', 'stormcaller', { p0: { health: 90 } });
    expect(res(s, 'shadow_drain', 'counterspell').state.players[0].health).toBe(90);
    expect(res(s, 'shadow_drain', 'dodge').state.players[0].health).toBe(90);
  });
});

describe('win / draw', () => {
  it('simultaneous lethal attacks => sudden death (2.1 §16.5), not a draw', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { health: 10 }, p1: { health: 10 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.phase).toBe('planning');
    expect(r.state.outcome).toBeNull();
    expect(r.state.suddenDeath).toBe(true);
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[1].health).toBe(1);
    expect(evs(r, 'MATCH_ENDED')).toEqual([]);
    expect(evs(r, 'SUDDEN_DEATH')).toEqual([{ type: 'SUDDEN_DEATH', round: 1 }]);
  });

  it('single lethal => the survivor wins; the dying player action still resolved', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { health: 10 } });
    const r = res(s, 'fireball', 'khushi_steal');
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 0 });
    expect(r.state.players[0].health).toBe(94); // khushi 6 still landed
    expect(r.state.phase).toBe('finished');
  });

  it('player 1 can win too', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { health: 1 } });
    const r = res(s, 'fireball', 'lightning_bolt');
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 1 });
  });

  it('burn tick can end the match', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p1: { health: 3, statuses: [status('burning', 1, 3, 0)] },
    });
    const r = res(s, 'dodge', 'dodge');
    expect(r.state.players[1].health).toBe(0);
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 0 });
  });

  it('both dying to burn ticks => sudden death, then a tie in sudden death is a draw', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p0: { health: 3, statuses: [status('burning', 1, 3, 1)] },
      p1: { health: 3, statuses: [status('burning', 1, 3, 0)] },
    });
    const r = res(s, 'dodge', 'dodge');
    expect(r.state.outcome).toBeNull();
    expect(r.state.suddenDeath).toBe(true);
    const again = structuredClone(s);
    again.suddenDeath = true;
    const r2 = res(again, 'dodge', 'dodge');
    expect(r2.state.outcome).toEqual({ kind: 'draw' });
  });

  it('health never goes below 0 (clamped)', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { health: 1 } });
    const r = res(s, 'lightning_bolt', 'dodge');
    expect(r.state.players[1].health).toBe(1); // dodged
    const r2 = res(s, 'lightning_bolt', 'fireball');
    expect(r2.state.players[1].health).toBe(0);
  });
});

describe('ultimate charge and Banka Yadav', () => {
  it('charge = floor(dealt/2) + floor(received/2) per round (odd damage floors)', () => {
    // Water 12 vs Fireball 18 => P0 deals 12 (6), receives 18 (9) => 15
    const r = res(mk('stormcaller', 'stormcaller'), 'water_surge', 'fireball');
    expect(r.state.players[0].ultimateCharge).toBe(15);
    expect(r.state.players[1].ultimateCharge).toBe(15);
    // Khushi 6 (3) vs Fireball 18 (9) = 12; plus odd: lightning 20 vs shadow curse via mage 8 -> 10 + 4
    const r2 = res(mk('stormcaller', 'shadow_mage'), 'lightning_bolt', 'shadow_curse');
    expect(r2.state.players[0].ultimateCharge).toBe(14); // 10 + 4
  });

  it('odd health damage floors: 7 dealt + 7 received -> 3 + 3 = 6', () => {
    const s = mk('stormcaller', 'stormcaller', {
      p0: { shields: [shield(11, 5)] },
      p1: { shields: [shield(11, 5)] },
    });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].ultimateCharge).toBe(6);
  });

  it('charge is capped at 100', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { ultimateCharge: 98 } });
    const r = res(s, 'fireball', 'fireball'); // +18
    expect(r.state.players[0].ultimateCharge).toBe(100);
  });

  it('charge counts health actually lost (capped by remaining health)', () => {
    // P1 has 5 health: P0 deals only 5 (2). P0 receives 18 (9) => 11
    const s = mk('stormcaller', 'stormcaller', { p1: { health: 5 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].ultimateCharge).toBe(11);
  });

  it('healing does not create charge', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { health: 50 } });
    const r = res(s, 'billi_summon', 'dodge', createScriptedRandom([0]));
    expect(r.state.players[0].ultimateCharge).toBe(0);
  });

  it('banka requires exactly full charge (99 rejected, 100 accepted)', () => {
    const s99 = mk('stormcaller', 'stormcaller', { p0: { ultimateCharge: 99 } });
    expect(validateAction(s99, 0, { actionId: 'banka_yadav' })).toEqual({
      ok: false,
      reason: 'insufficient_charge',
    });
    expect(rejection(() => res(s99, 'banka_yadav', 'dodge'))).toBe('insufficient_charge');
    const s100 = mk('stormcaller', 'stormcaller', { p0: { ultimateCharge: 100 } });
    expect(validateAction(s100, 0, { actionId: 'banka_yadav' })).toEqual({ ok: true });
    const av = getActionAvailability(s100, 0).find((a) => a.actionId === 'banka_yadav')!;
    expect(av).toMatchObject({ available: true, manaCost: 0, chargeCost: 100 });
  });

  it('banka costs no mana, deals 36, resets charge then re-earns same-round charge', () => {
    // P0 mana 0. Banka 36 dealt (18) + P1 fireball 18 received (9) = 27 charge after reset.
    const s = mk('stormcaller', 'stormcaller', { p0: { mana: 0, ultimateCharge: 100 } });
    const r = res(s, 'banka_yadav', 'fireball');
    expect(r.state.players[0].mana).toBe(0);
    expect(r.state.players[1].health).toBe(64);
    expect(r.state.players[0].health).toBe(82);
    expect(r.state.players[0].ultimateCharge).toBe(27);
    expect(r.state.players[1].ultimateCharge).toBe(27);
    expect(evs(r, 'ULTIMATE_SPENT')).toHaveLength(1);
  });

  it('banka is dodgeable and the charge is still spent', () => {
    const s = mk('stormcaller', 'stormcaller', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'banka_yadav', 'dodge');
    expect(r.state.players[1].health).toBe(100);
    expect(r.state.players[0].ultimateCharge).toBe(0);
    expect(evs(r, 'ATTACK_DODGED')[0]).toMatchObject({ attacker: 0, actionId: 'banka_yadav' });
  });

  it('banka is absorbed by shields: 30 shield + 36 => 6 health (charge 3)', () => {
    // P1 stone wall (16) on top of 14 existing = 30 shield.
    const s = mk('stormcaller', 'stormcaller', {
      p0: { ultimateCharge: 100 },
      p1: { shields: [shield(14, 5)] },
    });
    const r = res(s, 'banka_yadav', 'stone_wall');
    expect(r.state.players[1].health).toBe(94);
    expect(totalShield(r.state.players[1])).toBe(0);
    expect(r.state.players[0].ultimateCharge).toBe(3);
  });

  it('banka has no hidden bonuses: Soaked/Frozen do not change it', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p0: { ultimateCharge: 100 },
      p1: { statuses: [status('soaked', 1, 2, 0), status('frozen', 1, 2, 0)] },
    });
    const r = res(s, 'banka_yadav', 'fireball');
    // Fireball vs nothing on P0; banka flat 36 -> 64.
    expect(r.state.players[1].health).toBe(64);
  });
});

describe('Billi summon', () => {
  it('outcome 0: heal 8, recorded in draws and event, cooldown ready R6', () => {
    const r = res(
      mk('stormcaller', 'stormcaller', { p0: { health: 50 } }),
      'billi_summon',
      'dodge',
      createScriptedRandom([0]),
    );
    expect(r.state.players[0].health).toBe(58);
    expect(r.randomDraws).toEqual([0]);
    expect(evs(r, 'BILLI_SUMMONED')).toEqual([
      {
        type: 'BILLI_SUMMONED',
        player: 0,
        outcome: 'heal_8',
        baseDamage: 8,
        slash: 'dodged',
        slashLanded: false,
        totalDamage: 0,
      },
    ]);
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[0].cooldowns.billi_summon).toBe(6);
  });

  it('outcome 1: 10 shield for 2 rounds, protects in the same round', () => {
    const r = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'fireball',
      createScriptedRandom([1]),
    );
    // 18 - 10 absorbed = 8 health
    expect(r.state.players[0].health).toBe(92);
    expect(totalShield(r.state.players[0])).toBe(0);
    expect(r.randomDraws).toEqual([1]);
    expect(evs(r, 'BILLI_SUMMONED')[0]?.outcome).toBe('shield_10');
    const r2 = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'dodge',
      createScriptedRandom([1]),
    );
    expect(r2.state.players[0].shields).toEqual([
      { amount: 10, expiresAfterRound: 2, source: 'billi_summon' },
    ]);
  });

  it('outcome 2: guard reduces the same-round incoming attack by 6 and is consumed once', () => {
    const r = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'lightning_bolt',
      createScriptedRandom([2]),
    );
    expect(r.state.players[0].health).toBe(86); // 20 - 6
    expect(r.state.players[0].billiGuard).toBe(false);
    expect(evs(r, 'BILLI_SUMMONED')[0]?.outcome).toBe('reduce_next_attack_6');
    expect(evs(r, 'BILLI_GUARD_CONSUMED')[0]).toMatchObject({ player: 0, reducedBy: 6 });
    // Next attack is not reduced any more
    const r2 = res(next(r.state), 'dodge', 'water_surge');
    expect(r2.state.players[0].health).toBe(86); // dodged
    const r3 = res(next(r2.state), 'stone_wall', 'fireball');
    expect(r3.state.players[0].health).toBe(84); // 18 vs 16 shield, guard gone
  });

  it('guard persists when no attack comes, and is not consumed by dodged/countered attacks', () => {
    let r = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'dodge',
      createScriptedRandom([2]),
    );
    expect(r.state.players[0].billiGuard).toBe(true);
    r = res(next(r.state), 'dodge', 'fireball'); // dodged
    expect(r.state.players[0].billiGuard).toBe(true);
    expect(r.state.players[0].health).toBe(100);
    r = res(next(r.state), 'counterspell', 'fireball'); // countered
    expect(r.state.players[0].billiGuard).toBe(true);
    // finally: fireball vs fireball => 12 damage
    r = res(next(r.state), 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(88);
    expect(r.state.players[0].billiGuard).toBe(false);
  });

  it('guard does not reduce Burning ticks', () => {
    const s = mk('stormcaller', 'stormcaller', {
      round: 2,
      p0: { billiGuard: true, statuses: [status('burning', 1, 3, 1)] },
    });
    const r = res(s, 'dodge', 'dodge');
    expect(r.state.players[0].health).toBe(97);
    expect(r.state.players[0].billiGuard).toBe(true);
  });

  it('guard reduces pyromancer fireball 18 -> 12 and banka 36 -> 30', () => {
    const a = res(
      mk('stormcaller', 'pyromancer', { p0: { billiGuard: true } }),
      'dodge',
      'fireball',
    );
    expect(a.state.players[0].health).toBe(100); // dodged, sanity
    const b = res(
      mk('stormcaller', 'pyromancer', { p0: { billiGuard: true } }),
      'fireball',
      'fireball',
    );
    expect(b.state.players[0].health).toBe(88);
    const c = res(
      mk('stormcaller', 'stormcaller', { p0: { billiGuard: true }, p1: { ultimateCharge: 100 } }),
      'fireball',
      'banka_yadav',
    );
    expect(c.state.players[0].health).toBe(70);
  });

  it('guard cannot push damage below 0 (khushi 6 - 6 = 0)', () => {
    const r = res(
      mk('stormcaller', 'stormcaller', { p0: { billiGuard: true } }),
      'dodge',
      'khushi_steal',
    );
    expect(r.state.players[0].health).toBe(100); // dodged
    const r2 = res(
      mk('stormcaller', 'stormcaller', { p0: { billiGuard: true } }),
      'fireball',
      'khushi_steal',
    );
    expect(r2.state.players[0].health).toBe(100);
    expect(r2.state.players[0].billiGuard).toBe(false);
  });

  it('same scripted values produce identical results; seeded random is repeatable', () => {
    const a = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'billi_summon',
      createScriptedRandom([0, 1]),
    );
    const b = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'billi_summon',
      createScriptedRandom([0, 1]),
    );
    expect(a).toEqual(b);
    expect(a.randomDraws).toEqual([0, 1]);
    const outcomes = evs(a, 'BILLI_SUMMONED').map((e) => [e.player, e.outcome]);
    expect(outcomes).toEqual([
      [0, 'heal_8'],
      [1, 'shield_10'],
    ]);
    const s1 = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'dodge',
      createSeededRandom('abc'),
    );
    const s2 = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'dodge',
      createSeededRandom('abc'),
    );
    expect(s1).toEqual(s2);
    expect(s1.randomDraws).toHaveLength(1);
    expect(s1.randomDraws[0]).toBeGreaterThanOrEqual(0);
    expect(s1.randomDraws[0]).toBeLessThan(3);
  });

  it('no random draws are consumed when billi is not used', () => {
    const r = res(
      mk('stormcaller', 'stormcaller'),
      'fireball',
      'fireball',
      createScriptedRandom([]),
    );
    expect(r.randomDraws).toEqual([]);
  });

  it('a countered billi summon is a self action and still resolves (counterspell fizzles)', () => {
    const r = res(
      mk('stormcaller', 'stormcaller', { p0: { health: 50 } }),
      'billi_summon',
      'counterspell',
      createScriptedRandom([0]),
    );
    expect(r.state.players[0].health).toBe(58);
  });
});

describe('Khushi steal', () => {
  it('6 damage and steals 2 mana: P0 10-2+2 = 10, P1 10-3-2 = 5', () => {
    const r = res(
      mk('stormcaller', 'stormcaller'),
      'khushi_steal',
      'billi_summon',
      createScriptedRandom([0]),
    );
    expect(r.state.players[1].health).toBe(100); // 94 + 8 heal -> clamped 100
    expect(r.state.players[0].mana).toBe(10);
    expect(r.state.players[1].mana).toBe(5);
    expect(evs(r, 'MANA_STOLEN')[0]).toMatchObject({ thief: 0, victim: 1, amount: 2 });
  });

  it('6 damage lands (no heal): 94', () => {
    const r = res(
      mk('stormcaller', 'stormcaller', { p0: { mana: 5 } }),
      'khushi_steal',
      'counterspell',
    );
    expect(r.state.players[1].health).toBe(100);
    expect(r.state.players[1].mana).toBe(7); // countered: nothing stolen
    expect(r.state.players[0].mana).toBe(3);
    const r2 = res(
      mk('stormcaller', 'stormcaller', { p0: { mana: 5 } }),
      'khushi_steal',
      'stone_wall',
    );
    // shield absorbs all 6 but attack resolved => still steals 2; P1 mana 10 - 2 - 2 = 6
    expect(r2.state.players[1].health).toBe(100);
    expect(r2.state.players[1].mana).toBe(6);
    expect(r2.state.players[0].mana).toBe(5); // 5 - 2 + 2
  });

  it('steals only what the victim has after step 3 and never goes negative', () => {
    // P1 mana 3 uses fireball -> 1 left. Steals 1: P0 5 - 2 + 1 = 4; P1 0.
    const r = res(
      mk('stormcaller', 'stormcaller', { p0: { mana: 5 }, p1: { mana: 3 } }),
      'khushi_steal',
      'fireball',
    );
    expect(r.state.players[1].mana).toBe(0);
    expect(r.state.players[0].mana).toBe(4);
    // P1 mana 2 -> 0 after fireball: steals 0
    const r2 = res(
      mk('stormcaller', 'stormcaller', { p0: { mana: 5 }, p1: { mana: 2 } }),
      'khushi_steal',
      'fireball',
    );
    expect(r2.state.players[1].mana).toBe(0);
    expect(r2.state.players[0].mana).toBe(3);
  });

  it('steal does not overflow past 10 (stolen mana beyond cap is lost)', () => {
    // Max reachable after paying 2 is 8, so stolen 2 lands exactly on 10 and never above.
    const r = res(mk('stormcaller', 'stormcaller'), 'khushi_steal', 'fireball');
    expect(r.state.players[0].mana).toBe(10);
    expect(r.state.players[1].mana).toBe(6);
  });
});

describe('equal access and validation', () => {
  const players: PlayerIndex[] = [0, 1];

  it.each(CHARACTER_IDS)('%s: golu specials and banka are available to both indices', (c) => {
    for (const p of players) {
      const patch: Patch = { ultimateCharge: 100 };
      const s = mk(c, c, { p0: patch, p1: patch });
      for (const a of [
        'lallu_defence',
        'billi_summon',
        'khushi_steal',
        'banka_yadav',
        'dodge',
        'counterspell',
        'stone_wall',
      ] as ActionId[]) {
        expect(validateAction(s, p, { actionId: a })).toEqual({ ok: true });
      }
    }
  });

  it('golu specials produce identical effects for P0 and P1', () => {
    const a = res(mk('stormcaller', 'stormcaller'), 'lallu_defence', 'dodge');
    const b = res(mk('stormcaller', 'stormcaller'), 'dodge', 'lallu_defence');
    expect(totalShield(a.state.players[0])).toBe(20);
    expect(totalShield(b.state.players[1])).toBe(20);
    const c = res(
      mk('stormcaller', 'stormcaller'),
      'khushi_steal',
      'billi_summon',
      createScriptedRandom([0]),
    );
    const d = res(
      mk('stormcaller', 'stormcaller'),
      'billi_summon',
      'khushi_steal',
      createScriptedRandom([0]),
    );
    expect(c.state.players[1].mana).toBe(d.state.players[0].mana);
  });

  it('getActionAvailability returns one entry per action id', () => {
    const s = mk('pyromancer', 'frost_witch');
    const av = getActionAvailability(s, 0);
    expect(av.map((a) => a.actionId).sort()).toEqual([...ACTION_IDS].sort());
    expect(av.find((a) => a.actionId === 'fireball')).toMatchObject({
      available: true,
      manaCost: 2,
      chargeCost: 0,
      reason: null,
    });
    expect(av.find((a) => a.actionId === 'banka_yadav')).toMatchObject({
      available: false,
      reason: 'insufficient_charge',
    });
    expect(av.find((a) => a.actionId === 'frost_prison')).toMatchObject({
      available: false,
      reason: 'not_your_signature',
    });
    expect(av.find((a) => a.actionId === 'flame_burst')).toMatchObject({
      available: true,
      manaCost: 4,
    });
  });

  it('validateAction reasons', () => {
    const s = mk('stormcaller', 'stormcaller', {
      p0: { mana: 1, cooldowns: { stone_wall: 4 } },
      round: 3,
    });
    expect(validateAction(s, 0, { actionId: 'fireball' })).toEqual({
      ok: false,
      reason: 'insufficient_mana',
    });
    const s2 = mk('stormcaller', 'stormcaller', { round: 3, p0: { cooldowns: { stone_wall: 4 } } });
    expect(validateAction(s2, 0, { actionId: 'stone_wall' })).toEqual({
      ok: false,
      reason: 'on_cooldown',
    });
    const s3 = mk('stormcaller', 'stormcaller', { round: 4, p0: { cooldowns: { stone_wall: 4 } } });
    expect(validateAction(s3, 0, { actionId: 'stone_wall' })).toEqual({ ok: true });
    expect(validateAction(s2, 0, { actionId: 'nonsense' as unknown as ActionId })).toEqual({
      ok: false,
      reason: 'unknown_action',
    });
    const s4 = mk('stormcaller', 'stormcaller', { p0: { statuses: [status('frozen', 0, 1, 1)] } });
    expect(validateAction(s4, 0, { actionId: 'dodge' })).toEqual({
      ok: false,
      reason: 'frozen_cannot_dodge',
    });
    expect(validateAction(s4, 0, { actionId: 'fireball' })).toEqual({ ok: true });
  });

  it('invalid actions throw CombatRuleError from resolveRound for either player', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { mana: 0 } });
    expect(() => res(s, 'fireball', 'fireball')).toThrow(CombatRuleError);
    expect(() => res(s, 'flame_burst', 'dodge')).toThrow(CombatRuleError);
    expect(() => res(s, 'banka_yadav', 'dodge')).toThrow(CombatRuleError);
    expect(() => res(s, 'dodge', 'nonsense' as unknown as ActionId)).toThrow(CombatRuleError);
  });

  it('a lethal-health-0 state cannot be resolved again (finished)', () => {
    const s = mk('stormcaller', 'stormcaller', { p1: { health: 1 } });
    const r = res(s, 'fireball', 'fireball');
    expect(rejection(() => res(r.state, 'dodge', 'dodge'))).not.toBe('no_error');
  });
});

describe('purity', () => {
  function deepFreeze<T>(o: T): T {
    if (typeof o === 'object' && o !== null) {
      for (const v of Object.values(o)) deepFreeze(v);
      Object.freeze(o);
    }
    return o;
  }

  it('resolveRound and startNextRound do not mutate their inputs', () => {
    const s = deepFreeze(
      mk('stormcaller', 'stormcaller', {
        round: 2,
        p0: {
          shields: [shield(10, 5)],
          statuses: [status('burning', 1, 3, 1)],
          ultimateCharge: 100,
        },
        p1: { statuses: [status('soaked', 1, 2, 0)] },
      }),
    );
    const snapshot = JSON.stringify(s);
    const actions = deepFreeze<[{ actionId: ActionId }, { actionId: ActionId }]>([
      { actionId: 'banka_yadav' },
      { actionId: 'lightning_bolt' },
    ]);
    const r = resolveRound(s, actions, createScriptedRandom([]));
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(r.state).not.toBe(s);
    expect(r.state.players[0]).not.toBe(s.players[0]);
    const n = startNextRound(r.state, createSeededRandom('n'));
    expect(n.state.round).toBe(3);
    expect(r.state.round).toBe(2);
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it('validation functions do not mutate', () => {
    const s = deepFreeze(mk('stormcaller', 'stormcaller'));
    const snap = JSON.stringify(s);
    validateAction(s, 0, { actionId: 'fireball' });
    getActionAvailability(s, 1);
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('same inputs + same seed give identical output', async () => {
    await fc.assert(
      fc.property(
        fc.string(),
        fc.constantFrom(
          ...ACTION_IDS.filter((a) =>
            ['fireball', 'billi_summon', 'water_surge', 'dodge'].includes(a),
          ),
        ),
        (seed, action) => {
          const s = mk('stormcaller', 'stormcaller');
          const a = res(s, action, 'fireball', createSeededRandom(seed));
          const b = res(s, action, 'fireball', createSeededRandom(seed));
          expect(a).toEqual(b);
        },
      ),
    );
  });
});

describe('property: invariants over random legal matches', () => {
  it('health 0-100, mana 0-10, shield <= 30, charge 0-100; determinism; match ends consistently', async () => {
    const chars = fc.constantFrom(...CHARACTER_IDS);
    await fc.assert(
      fc.property(
        chars,
        chars,
        fc.string(),
        fc.array(fc.nat(1000), { minLength: 80, maxLength: 80 }),
        (c0, c1, seed, picks) => {
          const play = (): MatchState => {
            let state = createInitialState([c0, c1]);
            const rng = createSeededRandom(seed);
            let k = 0;
            for (let round = 1; round <= 40 && state.phase === 'planning'; round++) {
              const choose = (p: PlayerIndex): ActionId => {
                const legal = getActionAvailability(state, p).filter((a) => a.available);
                expect(legal.length).toBeGreaterThan(0);
                const pick = picks[k++ % picks.length] ?? 0;
                return legal[pick % legal.length]!.actionId;
              };
              const a0 = choose(0);
              const a1 = choose(1);
              const r = res(state, a0, a1, rng);
              for (const p of r.state.players) {
                expect(p.health).toBeGreaterThanOrEqual(0);
                expect(p.health).toBeLessThanOrEqual(100);
                expect(p.mana).toBeGreaterThanOrEqual(0);
                expect(p.mana).toBeLessThanOrEqual(10);
                expect(totalShield(p)).toBeLessThanOrEqual(30);
                expect(p.ultimateCharge).toBeGreaterThanOrEqual(0);
                expect(p.ultimateCharge).toBeLessThanOrEqual(100);
                expect(p.statuses.filter((s) => s.id === 'burning').length).toBeLessThanOrEqual(1);
              }
              const [h0, h1] = [r.state.players[0].health, r.state.players[1].health];
              if (h0 === 0 || h1 === 0) {
                expect(r.state.phase).toBe('finished');
                if (h0 === 0 && h1 === 0) {
                  // Both at 0 only ends the match in sudden death (§16.5): the health-damage
                  // tie-break gives a winner, or a draw when it is equal.
                  expect(['draw', 'win']).toContain(r.state.outcome?.kind);
                } else {
                  expect(r.state.outcome).toEqual({ kind: 'win', winner: h0 === 0 ? 1 : 0 });
                }
              } else {
                expect(r.state.phase).toBe('planning');
              }
              state = r.state.phase === 'finished' ? r.state : next(r.state);
            }
            return state;
          };
          expect(play()).toEqual(play());
        },
      ),
      { numRuns: 60 },
    );
  });
});

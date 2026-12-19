/**
 * Black-box, spec-derived tests for rules 2.0.0. Every expected number is hand-calculated from
 * docs/COMBAT_RULES.md section 15 (plus sections 1-14 where v2 does not override them).
 * Notation: R = round, P0/P1 = player indices, EG = earth_guardian (no attack passive).
 */
import { describe, expect, it } from 'vitest';
import {
  ACTION_CATEGORIES,
  ACTION_IDS,
  ACTIONS,
  ARENA_IDS,
  ARENA_POOL,
  ARENAS,
  CombatRuleError,
  PREDICTION,
  ROUND_EVENT_CONFIG,
  ROUND_EVENT_IDS,
  RULES_VERSION,
  SURGE_ELEMENTS,
  createInitialState,
  createRecordingRandom,
  createScriptedRandom,
  createSeededRandom,
  drawRoundEvent,
  getActionAvailability,
  getActionCategory,
  getStatus,
  hasStatus,
  isEventRound,
  normalizeState,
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
  PlayerPassiveState,
  PlayerState,
  RandomSource,
  RoundEvent,
  RoundResolution,
  ShieldInstance,
  ShieldSource,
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
  } = {},
): MatchState {
  const s = structuredClone(
    createInitialState([c0, c1], { arenaId: opts.arena ?? 'moonlit_plains' }),
  );
  s.round = opts.round ?? 1;
  s.roundEvent = opts.event ?? null;
  // Legacy tests exercise every action, so the helper state carries an unrestricted hand (2.1 §16.2).
  s.players[0] = { ...s.players[0], mana: 10, loadout: [...ACTION_IDS], ...opts.p0 };
  s.players[1] = { ...s.players[1], mana: 10, loadout: [...ACTION_IDS], ...opts.p1 };
  return s;
}
const pass = (
  stacks = 0,
  unbreakableUsed = false,
  elusiveRound: number | null = null,
): PlayerPassiveState => ({
  stacks,
  unbreakableUsed,
  elusiveRound,
});
const ev = (id: RoundEvent['id'], element: RoundEvent['element'] = null): RoundEvent => ({
  id,
  element,
});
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
const act = (actionId: ActionId, prediction?: ActionCategory | null): SubmittedAction =>
  prediction === undefined ? { actionId } : { actionId, prediction };
function res(
  state: MatchState,
  a0: ActionId | SubmittedAction,
  a1: ActionId | SubmittedAction,
  rng: RandomSource = createScriptedRandom([]),
): RoundResolution {
  return resolveRound(
    state,
    [typeof a0 === 'string' ? act(a0) : a0, typeof a1 === 'string' ? act(a1) : a1],
    rng,
  );
}
function evs<T extends CombatEventType>(
  r: { events: CombatEvent[] },
  type: T,
): Extract<CombatEvent, { type: T }>[] {
  return r.events.filter((e): e is Extract<CombatEvent, { type: T }> => e.type === type);
}
function dmg(r: RoundResolution, attacker: PlayerIndex, actionId?: ActionId) {
  return evs(r, 'DAMAGE_DEALT').find(
    (e) => e.attacker === attacker && (actionId === undefined || e.actionId === actionId),
  );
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
const passiveEvents = (r: RoundResolution, player: PlayerIndex) =>
  evs(r, 'PASSIVE_TRIGGERED').filter((e) => e.player === player);
const start = (s: MatchState, values: number[] = []) =>
  startNextRound(s, createScriptedRandom(values));

/** P0 (EG) casts `action` against a shielding EG and returns the pre-shield damage. */
function arenaHit(arena: ArenaId, action: ActionId, event: RoundEvent | null = null): number {
  const s = mk('earth_guardian', 'earth_guardian', { arena, event });
  return dmg(res(s, action, 'stone_wall'), 0, action)?.totalDamage ?? -1;
}

describe('§15 config and categories', () => {
  it('§15/§16 RULES_VERSION is 2.1.0', () => {
    expect(RULES_VERSION).toBe('2.1.0');
  });

  it('§15.5 categories are attack, defence, utility, ultimate', () => {
    expect([...ACTION_CATEGORIES]).toEqual(['attack', 'defence', 'utility', 'ultimate']);
  });

  it('§15.5 getActionCategory matches the category table for every action', () => {
    const expected: Record<ActionId, ActionCategory> = {
      fireball: 'attack',
      water_surge: 'attack',
      ice_shard: 'attack',
      lightning_bolt: 'attack',
      shadow_drain: 'attack',
      flame_burst: 'attack',
      frost_prison: 'attack',
      chain_spark: 'attack',
      soul_siphon: 'attack',
      shadow_curse: 'attack',
      khushi_steal: 'attack',
      stone_wall: 'defence',
      dodge: 'defence',
      counterspell: 'defence',
      mountain_guard: 'defence',
      lallu_defence: 'defence',
      spell_reflection: 'defence',
      billi_summon: 'utility',
      decoy_spell: 'utility',
      banka_yadav: 'ultimate',
      inferno: 'ultimate',
      absolute_zero: 'ultimate',
      thunder_god: 'ultimate',
      deaths_embrace: 'ultimate',
      titans_bulwark: 'ultimate',
      shadow_feint: 'ultimate',
      fake_ultimate: 'ultimate',
    };
    expect(ACTION_IDS.length).toBe(Object.keys(expected).length);
    for (const id of ACTION_IDS) expect(getActionCategory(id), id).toBe(expected[id]);
  });

  it('§15.6 bluff actions: mana, cooldown and group', () => {
    expect(ACTIONS.decoy_spell.manaCost).toBe(1);
    expect(ACTIONS.decoy_spell.cooldown).toBe(2);
    expect(ACTIONS.fake_ultimate.manaCost).toBe(1);
    expect(ACTIONS.fake_ultimate.cooldown).toBe(3);
    expect(ACTIONS.spell_reflection.manaCost).toBe(3);
    expect(ACTIONS.spell_reflection.cooldown).toBe(3);
    for (const id of ['decoy_spell', 'fake_ultimate', 'spell_reflection'] as const) {
      expect(ACTIONS[id].group).toBe('bluff');
    }
  });

  it('§15.4 character ultimates: group ultimate, 100 charge, 0 mana, uncounterable, own character', () => {
    const owners: [ActionId, CharacterId][] = [
      ['inferno', 'pyromancer'],
      ['absolute_zero', 'frost_witch'],
      ['thunder_god', 'stormcaller'],
      ['deaths_embrace', 'necromancer'],
      ['titans_bulwark', 'earth_guardian'],
      ['shadow_feint', 'shadow_mage'],
    ];
    for (const [id, owner] of owners) {
      const c = ACTIONS[id];
      expect(c.group, id).toBe('ultimate');
      expect(c.signatureOf, id).toBe(owner);
      expect(c.chargeCost, id).toBe(100);
      expect(c.manaCost, id).toBe(0);
      expect(c.counterable, id).toBe(false);
      expect(c.reflectable, id).toBe(false);
    }
  });

  it('§15.4/§15.6 only shadow_feint ignores Dodge; only fake_ultimate requiresCharge', () => {
    for (const id of ACTION_IDS) {
      expect(ACTIONS[id].ignoresDodge, id).toBe(id === 'shadow_feint');
      expect(ACTIONS[id].requiresCharge, id).toBe(id === 'fake_ultimate');
    }
  });

  it('§15.6 reflectable is exactly the counterable non-ultimate attacks', () => {
    for (const id of ACTION_IDS) {
      const c = ACTIONS[id];
      expect(c.reflectable, id).toBe(c.counterable && c.group !== 'ultimate');
    }
    expect(ACTIONS.khushi_steal.reflectable).toBe(true);
    expect(ACTIONS.banka_yadav.reflectable).toBe(false);
  });

  it('§15.5 prediction config: surcharge 1, +2 mana, +10 charge, lockout 1 round', () => {
    expect(PREDICTION).toMatchObject({
      surcharge: 1,
      manaReward: 2,
      chargeReward: 10,
      lockoutRounds: 1,
    });
  });

  it('§15.2 round event config numbers', () => {
    expect(ROUND_EVENT_CONFIG).toMatchObject({
      everyNRounds: 3,
      manaStormBonus: 2,
      healingSpringHeal: 6,
      eclipseChargeMultiplier: 2,
      surgeDamageBonus: 4,
      chaosCostReduction: 1,
      chaosMinimumCost: 1,
    });
  });

  it('§15.5 getActionAvailability exposes the category', () => {
    const s = mk('stormcaller', 'stormcaller');
    const av = getActionAvailability(s, 0);
    expect(av.find((a) => a.actionId === 'fireball')?.category).toBe('attack');
    expect(av.find((a) => a.actionId === 'dodge')?.category).toBe('defence');
    expect(av.find((a) => a.actionId === 'decoy_spell')?.category).toBe('utility');
    expect(av.find((a) => a.actionId === 'fake_ultimate')?.category).toBe('ultimate');
  });
});

describe('§15.1 arenas', () => {
  it('§15.1 the default arena is moonlit_plains and createInitialState accepts arenaId', () => {
    expect(createInitialState(['pyromancer', 'frost_witch']).arenaId).toBe('moonlit_plains');
    expect(
      createInitialState(['pyromancer', 'frost_witch'], { arenaId: 'storm_temple' }).arenaId,
    ).toBe('storm_temple');
  });

  it('§15.1 ARENA_POOL excludes moonlit_plains and has the six other arenas', () => {
    expect(ARENA_POOL).not.toContain('moonlit_plains');
    expect([...ARENA_POOL].sort()).toEqual(ARENA_IDS.filter((a) => a !== 'moonlit_plains').sort());
    expect(ARENA_POOL.length).toBe(6);
  });

  it('§15.1/§15.7 a fresh state has zeroed passives, prediction ready on round 1, no event', () => {
    const s = createInitialState(['pyromancer', 'frost_witch']);
    expect(s.rulesVersion).toBe('2.1.0');
    expect(s.roundEvent).toBeNull();
    for (const p of s.players) {
      expect(p.passive).toEqual({ stacks: 0, unbreakableUsed: false, elusiveRound: null });
      expect(p.predictionReadyOnRound).toBe(1);
    }
  });

  it('§15.1 moonlit_plains is neutral', () => {
    expect(arenaHit('moonlit_plains', 'fireball')).toBe(18);
    expect(arenaHit('moonlit_plains', 'lightning_bolt')).toBe(20);
    expect(arenaHit('moonlit_plains', 'ice_shard')).toBe(14);
  });

  it('§15.1 volcanic_crater: Fire attacks +3 damage, other elements unchanged', () => {
    expect(arenaHit('volcanic_crater', 'fireball')).toBe(21);
    expect(arenaHit('volcanic_crater', 'ice_shard')).toBe(14);
    expect(arenaHit('volcanic_crater', 'lightning_bolt')).toBe(20);
  });

  it('§15.1 volcanic_crater: Burning ticks for 4 instead of 3', () => {
    const run = (arena: ArenaId) => {
      const s = mk('earth_guardian', 'earth_guardian', {
        round: 2,
        arena,
        p1: { statuses: [status('burning', 1, 3, 0)] },
      });
      return evs(res(s, 'dodge', 'dodge'), 'BURN_TICK')[0]?.damage;
    };
    expect(run('moonlit_plains')).toBe(3);
    expect(run('volcanic_crater')).toBe(4);
  });

  it('§15.1 frozen_tundra: Ice +3 damage and Fire -2 damage', () => {
    expect(arenaHit('frozen_tundra', 'ice_shard')).toBe(17);
    expect(arenaHit('frozen_tundra', 'fireball')).toBe(16);
    expect(arenaHit('frozen_tundra', 'water_surge')).toBe(12);
  });

  it('§15.1 frozen_tundra: percentage first, then the flat -2 (Fireball vs Frozen = 22.5 - 2 = 20.5 -> 21)', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      arena: 'frozen_tundra',
      p1: { statuses: [status('frozen', 1, 2, 0)] },
    });
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(21);
  });

  it('§15.1 arena damage never goes below 0 and is always an integer (all arenas, all actions)', () => {
    for (const arena of ARENA_IDS) {
      for (const a of ['fireball', 'water_surge', 'khushi_steal', 'lightning_bolt'] as const) {
        const s = mk('earth_guardian', 'earth_guardian', {
          arena,
          p1: { billiGuard: true },
        });
        const d = dmg(res(s, a, 'stone_wall'), 0)?.totalDamage;
        expect(d, `${arena}/${a}`).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(d)).toBe(true);
      }
    }
  });

  it('§15.1 frozen_tundra Fire malus is a negative config value that is a floor-protected flat modifier', () => {
    expect(ARENAS.frozen_tundra.elementDamage.fire).toBe(-2);
    // Khushi (6, no element) with Billi Guard (-6) = 0, not negative, in the tundra.
    const s = mk('earth_guardian', 'earth_guardian', {
      arena: 'frozen_tundra',
      p1: { billiGuard: true },
    });
    expect(dmg(res(s, 'khushi_steal', 'stone_wall'), 0)?.totalDamage).toBe(0);
  });

  it('§15.1 haunted_forest: Shadow attacks +2 damage', () => {
    expect(arenaHit('haunted_forest', 'shadow_drain')).toBe(14);
    expect(arenaHit('haunted_forest', 'fireball')).toBe(18);
  });

  it('§15.1 haunted_forest: heals from Shadow actions +2', () => {
    const run = (arena: ArenaId) => {
      const s = mk('earth_guardian', 'earth_guardian', { arena, p0: { health: 50 } });
      return evs(res(s, 'shadow_drain', 'stone_wall'), 'HEALED').find((e) => e.player === 0)
        ?.amount;
    };
    expect(run('moonlit_plains')).toBe(5);
    expect(run('haunted_forest')).toBe(7);
  });

  it('§15.1 storm_temple: Lightning attacks +3 damage', () => {
    expect(arenaHit('storm_temple', 'lightning_bolt')).toBe(23);
    expect(arenaHit('storm_temple', 'fireball')).toBe(18);
  });

  it('§15.1 royal_palace: every newly granted shield +4', () => {
    const grant = (action: ActionId) => {
      const s = mk('earth_guardian', 'earth_guardian', { arena: 'royal_palace' });
      return evs(res(s, action, 'dodge'), 'SHIELD_GAINED').find((e) => e.player === 0)?.amount;
    };
    expect(grant('stone_wall')).toBe(22); // 18 (Earth Guardian) + 4
    expect(grant('mountain_guard')).toBe(18);
    expect(grant('lallu_defence')).toBe(24);
  });

  it('§15.1 royal_palace: the bonus applies to Billi shield_10 and is capped at 30 total', () => {
    const s = mk('stormcaller', 'stormcaller', { arena: 'royal_palace' });
    const r = res(s, 'billi_summon', 'dodge', createScriptedRandom([1]));
    expect(evs(r, 'SHIELD_GAINED')[0]?.amount).toBe(14);
    const s2 = mk('earth_guardian', 'earth_guardian', {
      arena: 'royal_palace',
      p0: { shields: [shield(16, 5, 'lallu_defence')] },
    });
    const r2 = res(s2, 'mountain_guard', 'dodge');
    expect(totalShield(r2.state.players[0])).toBe(30);
  });

  it('§15.1 sunken_shrine: Water attacks +3 damage', () => {
    expect(arenaHit('sunken_shrine', 'water_surge')).toBe(15);
    expect(arenaHit('sunken_shrine', 'fireball')).toBe(18);
  });

  it('§15.1 sunken_shrine: the Soaked bonus is +2 larger (Lightning vs Soaked 25 -> 27)', () => {
    const run = (arena: ArenaId) => {
      const s = mk('earth_guardian', 'earth_guardian', {
        round: 2,
        arena,
        p1: { statuses: [status('soaked', 1, 2, 0)] },
      });
      return dmg(res(s, 'lightning_bolt', 'stone_wall'), 0)?.totalDamage;
    };
    expect(run('moonlit_plains')).toBe(25);
    expect(run('sunken_shrine')).toBe(27);
  });

  it('§15.1 arena modifiers apply to ultimates too (Storm Temple + Thunder God, Volcanic + Inferno)', () => {
    const t = mk('stormcaller', 'earth_guardian', {
      arena: 'storm_temple',
      p0: { ultimateCharge: 100 },
    });
    expect(dmg(res(t, 'thunder_god', 'stone_wall'), 0)?.totalDamage).toBe(33);
    const v = mk('pyromancer', 'earth_guardian', {
      arena: 'volcanic_crater',
      p0: { ultimateCharge: 100 },
    });
    expect(dmg(res(v, 'inferno', 'stone_wall'), 0)?.totalDamage).toBe(31);
  });

  it('§15.1 the arena never changes during a match', () => {
    const s = mk('earth_guardian', 'earth_guardian', { arena: 'haunted_forest' });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.arenaId).toBe('haunted_forest');
    expect(start(r.state).state.arenaId).toBe('haunted_forest');
  });

  it('§15.1 arena modifier appears as a flat "arena" damage modifier', () => {
    const s = mk('earth_guardian', 'earth_guardian', { arena: 'volcanic_crater' });
    const mods = dmg(res(s, 'fireball', 'stone_wall'), 0)?.modifiers ?? [];
    expect(mods).toContainEqual({ kind: 'flat', source: 'arena', value: 3 });
  });
});

describe('§15.2 round event schedule and draw', () => {
  it('§15.2 events occur only on rounds divisible by 3', () => {
    for (let r = 1; r <= 30; r++) expect(isEventRound(r), `r${r}`).toBe(r % 3 === 0);
    expect(isEventRound(3)).toBe(true);
    expect(isEventRound(6)).toBe(true);
    expect(isEventRound(9)).toBe(true);
  });

  it('§15.2 drawRoundEvent returns null and consumes no draw on non-event rounds', () => {
    for (const r of [1, 2, 4, 5, 7, 8, 10]) {
      const rec = createRecordingRandom(createScriptedRandom([]));
      expect(drawRoundEvent(r, rec)).toBeNull();
      expect(rec.draws).toEqual([]);
    }
  });

  it('§15.2 the draw is uniform over the five events, indexed in declared order', () => {
    expect([...ROUND_EVENT_IDS]).toEqual([
      'mana_storm',
      'healing_spring',
      'magical_eclipse',
      'elemental_surge',
      'chaos_round',
    ]);
    for (const [i, id] of ROUND_EVENT_IDS.entries()) {
      const rec = createRecordingRandom(createScriptedRandom([i, 0]));
      const e = drawRoundEvent(3, rec);
      expect(e?.id).toBe(id);
      if (id !== 'elemental_surge') {
        expect(e?.element).toBeNull();
        expect(rec.draws).toEqual([i]);
      }
    }
  });

  it('§15.2 a seeded source hits all five events roughly uniformly', () => {
    const rng = createSeededRandom('v2-event-uniformity');
    const counts: Record<string, number> = {};
    for (let i = 0; i < 2000; i++) {
      const e = drawRoundEvent(6, rng);
      counts[e?.id ?? 'none'] = (counts[e?.id ?? 'none'] ?? 0) + 1;
    }
    for (const id of ROUND_EVENT_IDS) {
      expect(counts[id] ?? 0, id).toBeGreaterThan(300);
      expect(counts[id] ?? 0, id).toBeLessThan(500);
    }
  });

  it('§15.2 elemental_surge takes a second uniform draw for the element', () => {
    for (const [i, el] of SURGE_ELEMENTS.entries()) {
      const rec = createRecordingRandom(createScriptedRandom([3, i]));
      expect(drawRoundEvent(9, rec)).toEqual({ id: 'elemental_surge', element: el });
      expect(rec.draws).toEqual([3, i]);
    }
    expect([...SURGE_ELEMENTS]).toEqual(['fire', 'water', 'ice', 'lightning', 'shadow']);
  });

  it('§15.2 startNextRound into round 3 sets the public roundEvent and emits ROUND_EVENT', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 2 });
    const r = start(s, [2]);
    expect(r.state.round).toBe(3);
    expect(r.state.roundEvent).toEqual({ id: 'magical_eclipse', element: null });
    expect(evs(r, 'ROUND_EVENT')).toEqual([
      { type: 'ROUND_EVENT', round: 3, event: { id: 'magical_eclipse', element: null } },
    ]);
  });

  it('§15.2 startNextRound events are ROUND_STARTED, then ROUND_EVENT, then EVENT_EFFECT', () => {
    const r = start(mk('earth_guardian', 'earth_guardian', { round: 2 }), [0]);
    expect(r.events.map((e) => e.type)).toEqual([
      'ROUND_STARTED',
      'ROUND_EVENT',
      'EVENT_EFFECT',
      'EVENT_EFFECT',
    ]);
  });

  it('§15.2 non-event rounds emit only ROUND_STARTED, leave roundEvent null and draw nothing', () => {
    const rec = createRecordingRandom(createScriptedRandom([]));
    const r = startNextRound(mk('earth_guardian', 'earth_guardian', { round: 1 }), rec);
    expect(r.state.round).toBe(2);
    expect(r.state.roundEvent).toBeNull();
    expect(r.events.map((e) => e.type)).toEqual(['ROUND_STARTED']);
    expect(rec.draws).toEqual([]);
  });

  it('§15.2 the event lasts one round: round 4 has no event even if round 3 had one', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 3, event: ev('chaos_round') });
    expect(start(s).state.roundEvent).toBeNull();
  });

  it('§15.2 startNextRound consumes one draw for most events and two for elemental_surge', () => {
    const base = mk('earth_guardian', 'earth_guardian', { round: 5 });
    const one = createRecordingRandom(createScriptedRandom([4]));
    startNextRound(base, one);
    expect(one.draws).toEqual([4]);
    const two = createRecordingRandom(createScriptedRandom([3, 4]));
    const r = startNextRound(base, two);
    expect(two.draws).toEqual([3, 4]);
    expect(r.state.roundEvent).toEqual({ id: 'elemental_surge', element: 'shadow' });
  });
});

describe('§15.2 round events: effects', () => {
  it('§15.2 mana_storm: +2 extra mana at round start on top of the base regen', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      p0: { mana: 3 },
      p1: { mana: 4 },
    });
    const r = start(s, [0]);
    expect(r.state.players[0].mana).toBe(7); // 3 + 2 + 2
    expect(r.state.players[1].mana).toBe(8);
    const fx = evs(r, 'EVENT_EFFECT');
    expect(fx).toHaveLength(2);
    expect(fx.every((e) => e.event === 'mana_storm' && e.kind === 'mana')).toBe(true);
    expect(fx.map((e) => e.valueAfter)).toEqual([7, 8]);
  });

  it('§15.2 mana_storm: mana is capped at 10', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      p0: { mana: 9 },
      p1: { mana: 7 },
    });
    const r = start(s, [0]);
    expect(r.state.players[0].mana).toBe(10);
    expect(r.state.players[1].mana).toBe(10);
  });

  it('§15.2 healing_spring: each player heals 6 at round start', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      p0: { health: 80 },
      p1: { health: 50 },
    });
    const r = start(s, [1]);
    expect(r.state.players[0].health).toBe(86);
    expect(r.state.players[1].health).toBe(56);
    const fx = evs(r, 'EVENT_EFFECT');
    expect(fx.every((e) => e.event === 'healing_spring' && e.kind === 'heal')).toBe(true);
    expect(fx.map((e) => e.valueAfter)).toEqual([86, 56]);
  });

  it('§15.2 healing_spring: health is capped at 100', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 2, p0: { health: 97 } });
    const r = start(s, [1]);
    expect(r.state.players[0].health).toBe(100);
    expect(r.state.players[1].health).toBe(100);
  });

  it('§15.2 healing_spring: Cursed halves the heal (6 -> 3) and is consumed', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      p0: { health: 80, statuses: [status('cursed', 1, 4, 1)] },
      p1: { health: 80 },
    });
    const r = start(s, [1]);
    expect(r.state.players[0].health).toBe(83);
    expect(hasStatus(r.state.players[0], 'cursed')).toBe(false);
    expect(r.state.players[1].health).toBe(86);
  });

  it('§15.2 healing_spring is applied at round start, not during resolution', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 2, p0: { health: 60 } });
    const started = start(s, [1]);
    expect(started.state.players[0].health).toBe(66);
    const r = res(started.state, 'dodge', 'dodge');
    expect(r.state.players[0].health).toBe(66);
  });

  it('§15.2 magical_eclipse: charge gained from damage is doubled', () => {
    const run = (event: RoundEvent | null) => {
      const s = mk('earth_guardian', 'earth_guardian', { round: 3, event });
      return res(s, 'fireball', 'fireball').state.players[0].ultimateCharge;
    };
    expect(run(null)).toBe(18); // 9 dealt + 9 received
    expect(run(ev('magical_eclipse'))).toBe(36);
  });

  it('§15.2 magical_eclipse: doubled charge still caps at 100', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      event: ev('magical_eclipse'),
      p0: { ultimateCharge: 90 },
    });
    expect(res(s, 'fireball', 'fireball').state.players[0].ultimateCharge).toBe(100);
  });

  it('§15.2 magical_eclipse: prediction charge is doubled too (+10 -> +20)', () => {
    const run = (event: RoundEvent | null) => {
      const s = mk('earth_guardian', 'earth_guardian', { round: 3, event });
      return res(s, act('dodge', 'defence'), 'dodge').state.players[0].ultimateCharge;
    };
    expect(run(null)).toBe(10);
    expect(run(ev('magical_eclipse'))).toBe(20);
  });

  it('§15.2 elemental_surge: attacks of the drawn element deal +4 damage', () => {
    const run = (action: ActionId, el: RoundEvent['element']) => {
      const s = mk('earth_guardian', 'earth_guardian', {
        round: 3,
        event: ev('elemental_surge', el),
      });
      return dmg(res(s, action, 'stone_wall'), 0)?.totalDamage;
    };
    expect(run('fireball', 'fire')).toBe(22);
    expect(run('water_surge', 'water')).toBe(16);
    expect(run('ice_shard', 'ice')).toBe(18);
    expect(run('lightning_bolt', 'lightning')).toBe(24);
    expect(run('shadow_drain', 'shadow')).toBe(16);
  });

  it('§15.2 elemental_surge: other elements and non-elemental attacks are unaffected', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      event: ev('elemental_surge', 'fire'),
    });
    expect(dmg(res(s, 'ice_shard', 'stone_wall'), 0)?.totalDamage).toBe(14);
    expect(dmg(res(s, 'khushi_steal', 'stone_wall'), 0)?.totalDamage).toBe(6);
  });

  it('§15.2 elemental_surge applies to both players and is a flat "round_event" modifier', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      event: ev('elemental_surge', 'fire'),
    });
    const r = res(s, 'fireball', 'fireball');
    expect(dmg(r, 0)?.totalDamage).toBe(22);
    expect(dmg(r, 1)?.totalDamage).toBe(22);
    expect(dmg(r, 0)?.modifiers).toContainEqual({ kind: 'flat', source: 'round_event', value: 4 });
  });

  it('§15.2 elemental_surge stacks with the arena (Volcanic + Fire surge: 18 + 3 + 4 = 25)', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      arena: 'volcanic_crater',
      event: ev('elemental_surge', 'fire'),
    });
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(25);
  });

  it('§15.2 elemental_surge is flat: applied after percentage (Fireball vs Frozen 22.5 + 4 = 26.5 -> 27)', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      event: ev('elemental_surge', 'fire'),
      p1: { statuses: [status('frozen', 2, 3, 0)] },
    });
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(27);
  });

  it('§15.2 elemental_surge also boosts character ultimates of that element', () => {
    const s = mk('pyromancer', 'earth_guardian', {
      round: 3,
      event: ev('elemental_surge', 'fire'),
      p0: { ultimateCharge: 100 },
    });
    expect(dmg(res(s, 'inferno', 'stone_wall'), 0)?.totalDamage).toBe(32);
  });

  it('§15.2 chaos_round: mana costs 1 less, to a minimum of 1', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 3, event: ev('chaos_round') });
    const cost = (id: ActionId) =>
      getActionAvailability(s, 0).find((a) => a.actionId === id)?.manaCost;
    expect(cost('fireball')).toBe(1);
    expect(cost('lightning_bolt')).toBe(2);
    expect(cost('counterspell')).toBe(2);
    expect(cost('spell_reflection')).toBe(2);
    expect(cost('decoy_spell')).toBe(1); // already 1: minimum of 1
    expect(cost('fake_ultimate')).toBe(1);
  });

  it('§15.2 chaos_round: the discount is actually charged during resolution', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 3, event: ev('chaos_round') });
    const r = res(s, 'lightning_bolt', 'fireball');
    expect(r.state.players[0].mana).toBe(8); // 10 - 2
    expect(r.state.players[1].mana).toBe(9); // 10 - 1
  });

  it('§15.2 chaos_round: actions that cost 0 mana stay at 0 (ultimates)', () => {
    const s = mk('pyromancer', 'earth_guardian', {
      round: 3,
      event: ev('chaos_round'),
      p0: { ultimateCharge: 100 },
    });
    const r = res(s, 'inferno', 'stone_wall');
    expect(r.state.players[0].mana).toBe(10);
  });

  it('§15.2 chaos_round: the prediction surcharge is unchanged (Fireball 1 + surcharge 1)', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 3, event: ev('chaos_round') });
    const r = res(s, act('fireball', 'attack'), 'dodge');
    expect(evs(r, 'MANA_SPENT').find((e) => e.player === 0)?.amount).toBe(2);
    expect(evs(r, 'MANA_SPENT').find((e) => e.player === 0)?.predictionSurcharge).toBe(1);
  });

  it('§15.2 chaos_round: validation uses the discounted cost plus the full surcharge', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      event: ev('chaos_round'),
      p0: { mana: 1 },
    });
    expect(validateAction(s, 0, act('fireball')).ok).toBe(true);
    expect(validateAction(s, 0, act('fireball', 'attack'))).toEqual({
      ok: false,
      reason: 'insufficient_mana',
    });
  });

  it('§15.2 without chaos_round costs are the base costs', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 3, event: ev('mana_storm') });
    expect(getActionAvailability(s, 0).find((a) => a.actionId === 'fireball')?.manaCost).toBe(2);
  });
});

describe('§15.3 passives: Rising Flames (Pyromancer)', () => {
  it('§15.3 Rising Flames: a resolving Fire attack grants 1 Heat after damage (no bonus that round)', () => {
    const s = mk('pyromancer', 'earth_guardian');
    const r = res(s, 'fireball', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(18);
    expect(r.state.players[0].passive.stacks).toBe(1);
    expect(passiveEvents(r, 0)).toContainEqual(
      expect.objectContaining({ passive: 'rising_flames', effect: 'stack_gained', stacks: 1 }),
    );
  });

  it('§15.3 Rising Flames: +1 damage per Heat held at the start of resolution', () => {
    for (const heat of [1, 2, 3]) {
      const s = mk('pyromancer', 'earth_guardian', { p0: { passive: pass(heat) } });
      expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage, `heat ${heat}`).toBe(18 + heat);
    }
  });

  it('§15.3 Rising Flames caps at 2 Heat', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { passive: pass(2) } });
    const r = res(s, 'fireball', 'stone_wall');
    expect(r.state.players[0].passive.stacks).toBe(2);
  });

  it('§15.3 Rising Flames: Heat is flat, so it is applied after percentage (Frozen: 22.5 + 2 -> 25)', () => {
    const s = mk('pyromancer', 'earth_guardian', {
      round: 2,
      p0: { passive: pass(2) },
      p1: { statuses: [status('frozen', 1, 2, 0)] },
    });
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(25);
  });

  it('§15.3 Rising Flames: the v1 flat +2 Fireball bonus is gone (0 Heat = 18)', () => {
    const s = mk('pyromancer', 'earth_guardian');
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(18);
  });

  it('§15.3 Rising Flames: Flame Burst also grants Heat and benefits from it', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { passive: pass(2) } });
    const r = res(s, 'flame_burst', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(21); // 19 + 2 Heat
    expect(r.state.players[0].passive.stacks).toBe(2);
  });

  it('§15.3 Rising Flames: a non-Fire attack grants no Heat', () => {
    const s = mk('pyromancer', 'earth_guardian');
    expect(res(s, 'ice_shard', 'stone_wall').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Rising Flames: no Heat when the Fire attack is dodged', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { passive: pass(1) } });
    expect(res(s, 'fireball', 'dodge').state.players[0].passive.stacks).toBe(1);
  });

  it('§15.3 Rising Flames: no Heat when the Fire attack is countered', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { passive: pass(1) } });
    expect(res(s, 'fireball', 'counterspell').state.players[0].passive.stacks).toBe(1);
  });

  it('§15.3 Rising Flames: no Heat when the Fire attack is reflected', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { passive: pass(1) } });
    expect(res(s, 'fireball', 'spell_reflection').state.players[0].passive.stacks).toBe(1);
  });

  it('§15.3 Rising Flames: an Ice attack that resolves against her removes all Heat', () => {
    const s = mk('pyromancer', 'frost_witch', { p0: { passive: pass(3) } });
    const r = res(s, 'stone_wall', 'ice_shard');
    expect(r.state.players[0].passive.stacks).toBe(0);
    expect(passiveEvents(r, 0)).toContainEqual(
      expect.objectContaining({ passive: 'rising_flames', effect: 'stacks_lost', stacks: 0 }),
    );
  });

  it('§15.3 Rising Flames: an Ice attack she dodges does not remove Heat', () => {
    const s = mk('pyromancer', 'frost_witch', { p0: { passive: pass(3) } });
    expect(res(s, 'dodge', 'ice_shard').state.players[0].passive.stacks).toBe(3);
  });

  it('§15.3 Rising Flames: a non-Ice attack against her does not remove Heat', () => {
    const s = mk('pyromancer', 'frost_witch', { p0: { passive: pass(2) } });
    expect(res(s, 'stone_wall', 'water_surge').state.players[0].passive.stacks).toBe(2);
  });
});

describe('§15.3 passives: Frozen Focus (Frost Witch)', () => {
  it('§15.3 Frozen Focus: Frozen she applies lasts one extra round', () => {
    const fw = mk('frost_witch', 'earth_guardian');
    const e = evs(res(fw, 'ice_shard', 'stone_wall'), 'STATUS_APPLIED')[0];
    expect(e?.status).toBe('frozen');
    expect(e?.expiresAfterRound).toBe(3);
    const other = mk('earth_guardian', 'earth_guardian');
    expect(evs(res(other, 'ice_shard', 'stone_wall'), 'STATUS_APPLIED')[0]?.expiresAfterRound).toBe(
      2,
    );
  });

  it('§15.3 Frozen Focus: Ice attacks deal +3 against a target already Frozen at the start of resolution', () => {
    const s = mk('frost_witch', 'earth_guardian', {
      round: 2,
      p1: { statuses: [status('frozen', 1, 3, 0)] },
    });
    const r = res(s, 'ice_shard', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(17);
    expect(dmg(r, 0)?.modifiers).toContainEqual({ kind: 'flat', source: 'frozen_focus', value: 3 });
  });

  it('§15.3 Frozen Focus: no bonus against a target that is not yet Frozen (Frozen applied this round does not count)', () => {
    const s = mk('frost_witch', 'earth_guardian');
    expect(dmg(res(s, 'ice_shard', 'stone_wall'), 0)?.totalDamage).toBe(14);
  });

  it('§15.3 Frozen Focus: Frost Prison also gets +3 against Frozen (10 -> 13)', () => {
    const s = mk('frost_witch', 'earth_guardian', {
      round: 2,
      p1: { statuses: [status('frozen', 1, 3, 0)] },
    });
    expect(dmg(res(s, 'frost_prison', 'stone_wall'), 0)?.totalDamage).toBe(13);
  });

  it('§15.3 Frozen Focus: only Ice attacks get the bonus (Fireball vs Frozen is 22.5 -> 23, no +3)', () => {
    const s = mk('frost_witch', 'earth_guardian', {
      round: 2,
      p1: { statuses: [status('frozen', 1, 3, 0)] },
    });
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(23);
  });
});

describe('§15.3 passives: Charged Energy (Stormcaller)', () => {
  it('§15.3 Charged Energy: a resolving Lightning attack grants 1 Charge', () => {
    const s = mk('stormcaller', 'earth_guardian');
    const r = res(s, 'lightning_bolt', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(20);
    expect(r.state.players[0].passive.stacks).toBe(1);
    expect(passiveEvents(r, 0)).toContainEqual(
      expect.objectContaining({ passive: 'charged_energy', effect: 'stack_gained', stacks: 1 }),
    );
  });

  it('§15.3 Charged Energy: Chain Spark counts as a Lightning attack', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(1) } });
    expect(res(s, 'chain_spark', 'stone_wall').state.players[0].passive.stacks).toBe(2);
  });

  it('§15.3 Charged Energy: non-Lightning attacks grant nothing', () => {
    const s = mk('stormcaller', 'earth_guardian');
    expect(res(s, 'fireball', 'stone_wall').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Charged Energy: a Lightning attack at 3 Charge deals +8 and spends all Charge', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(3) } });
    const r = res(s, 'lightning_bolt', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(28);
    expect(dmg(r, 0)?.modifiers).toContainEqual({
      kind: 'flat',
      source: 'charged_energy',
      value: 8,
    });
    expect(passiveEvents(r, 0)).toContainEqual(
      expect.objectContaining({ passive: 'charged_energy', effect: 'stacks_spent', stacks: 0 }),
    );
  });

  it('§15.3 Charged Energy: the spending cast does not gain Charge that round', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(3) } });
    expect(res(s, 'lightning_bolt', 'stone_wall').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Charged Energy: below 3 Charge there is no bonus (2 Charge = 20)', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(2) } });
    const r = res(s, 'lightning_bolt', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(20);
    expect(r.state.players[0].passive.stacks).toBe(3);
  });

  it('§15.3 Charged Energy: Charge is capped at 3 and survives non-Lightning casts', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(3) } });
    expect(res(s, 'fireball', 'stone_wall').state.players[0].passive.stacks).toBe(3);
  });

  it('§15.3 Charged Energy: no Charge when the Lightning attack is dodged or countered', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(1) } });
    expect(res(s, 'lightning_bolt', 'dodge').state.players[0].passive.stacks).toBe(1);
    expect(res(s, 'lightning_bolt', 'counterspell').state.players[0].passive.stacks).toBe(1);
  });

  it('§15.3 Charged Energy: the +8 is flat and stacks with Soaked (20 + 5 + 8 = 33)', () => {
    const s = mk('stormcaller', 'earth_guardian', {
      round: 2,
      p0: { passive: pass(3) },
      p1: { statuses: [status('soaked', 1, 2, 0)] },
    });
    expect(dmg(res(s, 'lightning_bolt', 'stone_wall'), 0)?.totalDamage).toBe(33);
  });
});

describe('§15.3 passives: Soul Harvest (Necromancer)', () => {
  it('§15.3 Soul Harvest: an attack dealing 10+ health damage grants 1 Soul', () => {
    const s = mk('necromancer', 'earth_guardian');
    const r = res(s, 'fireball', 'khushi_steal');
    expect(r.state.players[0].passive.stacks).toBe(1);
    expect(passiveEvents(r, 0)).toContainEqual(
      expect.objectContaining({ passive: 'soul_harvest', effect: 'stack_gained', stacks: 1 }),
    );
  });

  it('§15.3 Soul Harvest: threshold boundary is health damage after shields (10 yes, 9 no)', () => {
    const ten = mk('necromancer', 'earth_guardian', { p1: { shields: [shield(2, 5)] } });
    expect(res(ten, 'water_surge', 'khushi_steal').state.players[0].passive.stacks).toBe(1);
    const nine = mk('necromancer', 'earth_guardian', { p1: { shields: [shield(3, 5)] } });
    expect(res(nine, 'water_surge', 'khushi_steal').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Soul Harvest: damage fully absorbed by a shield grants no Soul', () => {
    const s = mk('necromancer', 'earth_guardian');
    expect(res(s, 'fireball', 'stone_wall').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Soul Harvest: small attacks (6 damage) grant no Soul', () => {
    const s = mk('necromancer', 'earth_guardian');
    expect(res(s, 'khushi_steal', 'khushi_steal').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Soul Harvest: Souls cap at 3', () => {
    const s = mk('necromancer', 'earth_guardian', { p0: { passive: pass(3) } });
    expect(res(s, 'fireball', 'khushi_steal').state.players[0].passive.stacks).toBe(3);
  });

  it('§15.3 Soul Harvest: a dodged attack grants no Soul', () => {
    const s = mk('necromancer', 'earth_guardian');
    expect(res(s, 'fireball', 'dodge').state.players[0].passive.stacks).toBe(0);
  });

  it('§15.3 Soul Harvest: Shadow heals get +1 per Soul held at the start of resolution', () => {
    const heal = (souls: number) => {
      const s = mk('necromancer', 'earth_guardian', {
        p0: { health: 50, passive: pass(souls) },
      });
      return evs(res(s, 'shadow_drain', 'stone_wall'), 'HEALED').find((e) => e.player === 0)
        ?.amount;
    };
    expect(heal(0)).toBe(5); // v2 base heal is 5 (the v1 override of 7 is removed)
    expect(heal(1)).toBe(6);
    expect(heal(2)).toBe(7);
    expect(heal(3)).toBe(8);
  });

  it("§15.3 Soul Harvest: Souls gained this round do not boost this round's heal", () => {
    const s = mk('necromancer', 'earth_guardian', { p0: { health: 50 } });
    const r = res(s, 'shadow_drain', 'khushi_steal');
    expect(evs(r, 'HEALED').find((e) => e.player === 0)?.amount).toBe(5);
    expect(r.state.players[0].passive.stacks).toBe(1); // 12 health damage >= 10
  });

  it('§15.3 Soul Harvest: Soul Siphon heal 6 + Souls', () => {
    const s = mk('necromancer', 'earth_guardian', { p0: { health: 50, passive: pass(2) } });
    const r = res(s, 'soul_siphon', 'stone_wall');
    expect(evs(r, 'HEALED').find((e) => e.player === 0)?.amount).toBe(8);
  });

  it('§15.3 Soul Harvest: non-Shadow heals are not boosted (Billi heal_8 stays 8)', () => {
    const s = mk('necromancer', 'earth_guardian', { p0: { health: 50, passive: pass(3) } });
    const r = res(s, 'billi_summon', 'dodge', createScriptedRandom([0]));
    expect(evs(r, 'HEALED').find((e) => e.player === 0)?.amount).toBe(8);
  });
});

describe('§15.3 passives: Unbreakable (Earth Guardian)', () => {
  it('§15.3 Unbreakable: Stone Wall grants 18 shield', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    expect(evs(res(s, 'stone_wall', 'dodge'), 'SHIELD_GAINED')[0]?.amount).toBe(18);
  });

  it('§15.3 Unbreakable: health in 1..30 after the damage batch grants a 4 shield until end of next round', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { health: 48 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(30);
    expect(r.state.players[0].passive.unbreakableUsed).toBe(true);
    const g = evs(r, 'SHIELD_GAINED').find((e) => e.source === 'unbreakable');
    expect(g).toMatchObject({ player: 0, amount: 4, expiresAfterRound: 2 });
    expect(totalShield(r.state.players[0])).toBe(4);
    expect(passiveEvents(r, 0)).toContainEqual(
      expect.objectContaining({ passive: 'unbreakable', effect: 'emergency_shield' }),
    );
  });

  it('§15.3 Unbreakable: does not trigger at 31 health', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { health: 49 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(31);
    expect(r.state.players[0].passive.unbreakableUsed).toBe(false);
    expect(totalShield(r.state.players[0])).toBe(0);
  });

  it('§15.3 Unbreakable: triggers at exactly 1 health', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { health: 19 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[0].passive.unbreakableUsed).toBe(true);
  });

  it('§15.3 Unbreakable: does not save a player reduced to 0', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { health: 18 } });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(0);
    expect(r.state.players[0].passive.unbreakableUsed).toBe(false);
  });

  it('§15.3 Unbreakable: only once per match', () => {
    const s = mk('earth_guardian', 'stormcaller', {
      p0: { health: 48, passive: pass(0, true) },
    });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(30);
    expect(evs(r, 'SHIELD_GAINED').some((e) => e.source === 'unbreakable')).toBe(false);
  });

  it('§15.3 Unbreakable: the emergency shield protects in the next round and then expires', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { health: 48 } });
    const r1 = res(s, 'fireball', 'fireball');
    const r2s = start(r1.state).state;
    const r2 = res(r2s, 'dodge', 'fireball');
    expect(dmg(r2, 1)).toBeUndefined(); // dodged: no damage event, nothing to absorb
    const r2b = res(r2s, 'khushi_steal', 'khushi_steal');
    expect(dmg(r2b, 1)?.absorbedByShield).toBe(4);
    const r3 = start(r2b.state, [2]).state; // round 3 is an event round: scripted draw (magical_eclipse)
    expect(totalShield(r3.players[0])).toBe(0);
  });

  it('§15.3 Unbreakable: other characters never get the emergency shield', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { health: 48 } });
    const r = res(s, 'fireball', 'fireball');
    expect(evs(r, 'SHIELD_GAINED').some((e) => e.source === 'unbreakable')).toBe(false);
  });
});

describe('§15.3 passives: Elusive Presence (Shadow Mage)', () => {
  it('§15.3 Elusive Presence: a successful Dodge refunds 1 mana', () => {
    const s = mk('shadow_mage', 'earth_guardian');
    const r = res(s, 'dodge', 'fireball');
    expect(r.state.players[0].mana).toBe(9); // 10 - 2 + 1
    expect(evs(r, 'MANA_REFUNDED')).toEqual([
      { type: 'MANA_REFUNDED', player: 0, amount: 1, reason: 'shadow_mage_dodge' },
    ]);
  });

  it('§15.3 Elusive Presence: every successful Dodge refunds, not only the first', () => {
    const s = mk('shadow_mage', 'earth_guardian', { p0: { hasSuccessfulDodge: true } });
    const r = res(s, 'dodge', 'fireball');
    expect(r.state.players[0].mana).toBe(9);
    const r2 = res(start(r.state).state, 'dodge', 'fireball');
    expect(evs(r2, 'MANA_REFUNDED')).toHaveLength(1);
  });

  it('§15.3 Elusive Presence: a wasted Dodge refunds nothing and grants no Elusive', () => {
    const s = mk('shadow_mage', 'earth_guardian');
    const r = res(s, 'dodge', 'stone_wall');
    expect(r.state.players[0].mana).toBe(8);
    expect(r.state.players[0].passive.elusiveRound).toBeNull();
    expect(evs(r, 'MANA_REFUNDED')).toHaveLength(0);
  });

  it('§15.3 Elusive Presence: a successful Dodge makes her Elusive for the next round', () => {
    const r = res(mk('shadow_mage', 'earth_guardian'), 'dodge', 'fireball');
    expect(r.state.players[0].passive.elusiveRound).toBe(2);
    expect(passiveEvents(r, 0).map((e) => e.effect)).toEqual(
      expect.arrayContaining(['refund', 'elusive']),
    );
  });

  it('§15.3 Elusive Presence: Elusive direct attacks deal +4 damage next round', () => {
    const s = mk('shadow_mage', 'earth_guardian', {
      round: 2,
      p0: { passive: pass(0, false, 2) },
    });
    const r = res(s, 'fireball', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(22);
    expect(dmg(r, 0)?.modifiers).toContainEqual({ kind: 'flat', source: 'elusive', value: 4 });
  });

  it('§15.3 Elusive Presence: the bonus is gone the round after (elusiveRound 2 does not apply in round 3)', () => {
    const s = mk('shadow_mage', 'earth_guardian', {
      round: 3,
      p0: { passive: pass(0, false, 2) },
    });
    expect(dmg(res(s, 'fireball', 'stone_wall'), 0)?.totalDamage).toBe(18);
  });

  it('§15.3 Elusive Presence: no bonus in the round of the Dodge itself', () => {
    const s = mk('shadow_mage', 'earth_guardian');
    expect(dmg(res(s, 'dodge', 'fireball'), 0)).toBeUndefined();
    expect(dmg(res(s, 'shadow_curse', 'stone_wall'), 0)?.totalDamage).toBe(8);
  });

  it('§15.3 Elusive Presence: other characters never refund on Dodge', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'dodge', 'fireball');
    expect(r.state.players[0].mana).toBe(8);
    expect(evs(r, 'MANA_REFUNDED')).toHaveLength(0);
  });
});

describe('§15.3 passive bookkeeping', () => {
  it('§15.3 characters without a stack passive keep stacks at 0', () => {
    for (const c of ['frost_witch', 'earth_guardian', 'shadow_mage'] as const) {
      const s = mk(c, 'stormcaller');
      const r = res(s, 'fireball', 'lightning_bolt');
      expect(r.state.players[0].passive.stacks, c).toBe(0);
    }
  });

  it("§15.3 the opponent's passive state is unaffected by the other player's casts", () => {
    const s = mk('pyromancer', 'stormcaller');
    const r = res(s, 'fireball', 'dodge');
    expect(r.state.players[1].passive).toEqual({
      stacks: 0,
      unbreakableUsed: false,
      elusiveRound: null,
    });
  });
});

describe('§15.4 character ultimates', () => {
  const ULTS: [ActionId, CharacterId, number][] = [
    ['inferno', 'pyromancer', 28],
    ['absolute_zero', 'frost_witch', 22],
    ['thunder_god', 'stormcaller', 30],
    ['deaths_embrace', 'necromancer', 24],
    ['shadow_feint', 'shadow_mage', 24],
  ];
  const ALL: [ActionId, CharacterId][] = [
    ...ULTS.map(([a, c]): [ActionId, CharacterId] => [a, c]),
    ['titans_bulwark', 'earth_guardian'],
  ];

  for (const [id, owner, base] of ULTS) {
    it(`§15.4 ${id}: deals ${base} damage, costs 100 charge and 0 mana, cannot be countered`, () => {
      const s = mk(owner, 'earth_guardian', { p0: { ultimateCharge: 100 } });
      const r = res(s, id, 'counterspell');
      expect(dmg(r, 0, id)?.totalDamage).toBe(base);
      expect(evs(r, 'COUNTERSPELL_FIZZLED')).toHaveLength(1);
      expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(0);
      expect(evs(r, 'ULTIMATE_SPENT')[0]).toMatchObject({ player: 0, actionId: id, amount: 100 });
      expect(r.state.players[0].mana).toBe(10);
    });
  }

  for (const [id, owner] of ALL) {
    it(`§15.4 ${id}: only ${owner} may use it`, () => {
      const wrong = mk(owner === 'pyromancer' ? 'frost_witch' : 'pyromancer', owner, {
        p0: { ultimateCharge: 100 },
        p1: { ultimateCharge: 100 },
      });
      expect(validateAction(wrong, 0, act(id))).toEqual({
        ok: false,
        reason: 'not_your_signature',
      });
      expect(validateAction(wrong, 1, act(id)).ok).toBe(true);
    });

    it(`§15.4 ${id}: requires exactly 100 charge (99 is rejected)`, () => {
      const s = mk(owner, 'earth_guardian', { p0: { ultimateCharge: 99 } });
      expect(validateAction(s, 0, act(id))).toEqual({ ok: false, reason: 'insufficient_charge' });
      const ok = mk(owner, 'earth_guardian', { p0: { ultimateCharge: 100 } });
      expect(validateAction(ok, 0, act(id)).ok).toBe(true);
    });

    it(`§15.4 ${id}: is available with 0 mana when charged`, () => {
      const s = mk(owner, 'earth_guardian', { p0: { mana: 0, ultimateCharge: 100 } });
      expect(validateAction(s, 0, act(id)).ok).toBe(true);
    });
  }

  it('§15.4 ultimates consume all 100 charge (charge earned in the same round is added after)', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'inferno', 'counterspell');
    // 28 health damage dealt -> floor(28/2) = 14 charge awarded after the spend.
    expect(r.state.players[0].ultimateCharge).toBe(14);
  });

  it('§15.4 inferno applies Burning', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const e = evs(res(s, 'inferno', 'stone_wall'), 'STATUS_APPLIED')[0];
    expect(e).toMatchObject({ player: 1, status: 'burning', expiresAfterRound: 3 });
  });

  it('§15.4 inferno can be dodged', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'inferno', 'dodge');
    expect(evs(r, 'ATTACK_DODGED')).toHaveLength(1);
    expect(dmg(r, 0)).toBeUndefined();
  });

  it('§15.4 inferno benefits from Rising Flames (+1 per Heat)', () => {
    const s = mk('pyromancer', 'earth_guardian', {
      p0: { ultimateCharge: 100, passive: pass(3) },
    });
    expect(dmg(res(s, 'inferno', 'stone_wall'), 0)?.totalDamage).toBe(31);
  });

  it('§15.4 absolute_zero applies Frozen (Frost Witch: one extra round)', () => {
    const s = mk('frost_witch', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const e = evs(res(s, 'absolute_zero', 'stone_wall'), 'STATUS_APPLIED')[0];
    expect(e).toMatchObject({ player: 1, status: 'frozen', expiresAfterRound: 3 });
  });

  it('§15.4 thunder_god deals +8 against Soaked and consumes Soaked (38)', () => {
    const s = mk('stormcaller', 'earth_guardian', {
      round: 2,
      p0: { ultimateCharge: 100 },
      p1: { statuses: [status('soaked', 1, 2, 0)] },
    });
    const r = res(s, 'thunder_god', 'stone_wall');
    expect(dmg(r, 0)?.totalDamage).toBe(38);
    expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
  });

  it('§15.4 deaths_embrace heals the caster 12 if it resolves', () => {
    const s = mk('necromancer', 'earth_guardian', {
      p0: { health: 50, ultimateCharge: 100 },
    });
    const r = res(s, 'deaths_embrace', 'counterspell');
    const h = evs(r, 'HEALED').find((e) => e.player === 0);
    expect(h).toMatchObject({ source: 'deaths_embrace', amount: 12 });
    expect(r.state.players[0].health).toBe(62);
  });

  it('§15.4 deaths_embrace does not heal when dodged', () => {
    const s = mk('necromancer', 'earth_guardian', {
      p0: { health: 50, ultimateCharge: 100 },
    });
    const r = res(s, 'deaths_embrace', 'dodge');
    expect(evs(r, 'HEALED')).toHaveLength(0);
    expect(r.state.players[0].health).toBe(50);
  });

  it('§15.4 deaths_embrace heal is boosted by Souls (12 + 2 = 14) and halved by Cursed', () => {
    const boosted = mk('necromancer', 'earth_guardian', {
      p0: { health: 50, ultimateCharge: 100, passive: pass(2) },
    });
    expect(evs(res(boosted, 'deaths_embrace', 'stone_wall'), 'HEALED')[0]?.amount).toBe(14);
    const cursed = mk('necromancer', 'earth_guardian', {
      round: 2,
      p0: { health: 50, ultimateCharge: 100, statuses: [status('cursed', 1, 3, 1)] },
    });
    expect(evs(res(cursed, 'deaths_embrace', 'stone_wall'), 'HEALED')[0]?.amount).toBe(6);
  });

  it('§15.4 shadow_feint cannot be dodged: damage lands and applies Cursed', () => {
    const s = mk('shadow_mage', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'shadow_feint', 'dodge');
    expect(dmg(r, 0)?.totalDamage).toBe(24);
    expect(evs(r, 'ATTACK_DODGED')).toHaveLength(0);
    expect(evs(r, 'STATUS_APPLIED').find((e) => e.status === 'cursed')?.player).toBe(1);
  });

  it('§15.4 shadow_feint against a Dodging Shadow Mage grants no refund or Elusive to the dodger', () => {
    const t = mk('shadow_mage', 'shadow_mage', { p0: { ultimateCharge: 100 } });
    const r = res(t, 'shadow_feint', 'dodge');
    expect(evs(r, 'MANA_REFUNDED')).toHaveLength(0);
    expect(r.state.players[1].passive.elusiveRound).toBeNull();
  });

  it('§15.4 other ultimates (banka_yadav) can still be dodged', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'banka_yadav', 'dodge');
    expect(evs(r, 'ATTACK_DODGED')).toHaveLength(1);
  });

  it('§15.4 shadow_feint takes Elusive (+4) like any passive modifier', () => {
    const s = mk('shadow_mage', 'earth_guardian', {
      round: 2,
      p0: { ultimateCharge: 100, passive: pass(0, false, 2) },
    });
    expect(dmg(res(s, 'shadow_feint', 'stone_wall'), 0)?.totalDamage).toBe(28);
  });

  it('§15.4 titans_bulwark grants a 20 shield until end of next round and heals 6', () => {
    const s = mk('earth_guardian', 'stormcaller', {
      p0: { health: 60, ultimateCharge: 100 },
    });
    const r = res(s, 'titans_bulwark', 'dodge');
    const g = evs(r, 'SHIELD_GAINED').find((e) => e.player === 0);
    expect(g).toMatchObject({ source: 'titans_bulwark', amount: 20, expiresAfterRound: 2 });
    expect(totalShield(r.state.players[0])).toBe(20);
    expect(evs(r, 'HEALED').find((e) => e.player === 0)).toMatchObject({
      source: 'titans_bulwark',
      amount: 6,
    });
    expect(r.state.players[0].health).toBe(66);
  });

  it('§15.4 titans_bulwark shield respects the 30 cap with existing shields', () => {
    const s = mk('earth_guardian', 'stormcaller', {
      p0: { ultimateCharge: 100, shields: [shield(12, 5, 'lallu_defence')] },
    });
    const r = res(s, 'titans_bulwark', 'dodge');
    expect(totalShield(r.state.players[0])).toBe(30);
    const g = evs(r, 'SHIELD_GAINED')[0];
    expect(g?.requested).toBe(20);
    expect(g?.amount).toBe(18);
  });

  it('§15.4 titans_bulwark is self-targeted: it is not a dodge target and a Counterspell fizzles against it', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'titans_bulwark', 'counterspell');
    expect(evs(r, 'COUNTERSPELL_FIZZLED')).toHaveLength(1);
    expect(totalShield(r.state.players[0])).toBe(20);
    const d = res(s, 'titans_bulwark', 'fireball');
    expect(dmg(d, 1)?.absorbedByShield).toBe(18);
  });

  it('§15.4 Banka Yadav is unchanged: 36 damage, dodgeable, not counterable', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'banka_yadav', 'counterspell');
    expect(dmg(r, 0)?.totalDamage).toBe(36);
    expect(evs(r, 'COUNTERSPELL_FIZZLED')).toHaveLength(1);
  });

  it('§15.4 ultimates cannot be reflected: Spell Reflection has no effect and the ultimate lands', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'inferno', 'spell_reflection');
    expect(dmg(r, 0)?.totalDamage).toBe(28);
    expect(evs(r, 'SPELL_REFLECTED')).toHaveLength(0);
    expect(r.state.players[0].health).toBe(100);
    expect(r.state.players[1].mana).toBe(7); // reflection mana still spent
  });

  it('§15.4 Banka Yadav cannot be reflected either', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'banka_yadav', 'spell_reflection');
    expect(dmg(r, 0)?.totalDamage).toBe(36);
    expect(evs(r, 'SPELL_REFLECTED')).toHaveLength(0);
  });
});

describe('§15.5 prediction', () => {
  it('§15.5 prediction is available from round 1 (predictionReadyOnRound 1 <= round)', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    expect(validateAction(s, 0, act('dodge', 'attack')).ok).toBe(true);
  });

  it('§15.5 prediction is rejected while predictionReadyOnRound > round', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      p0: { predictionReadyOnRound: 3 },
    });
    expect(validateAction(s, 0, act('dodge', 'attack'))).toEqual({
      ok: false,
      reason: 'prediction_unavailable',
    });
    expect(validateAction(s, 0, act('dodge')).ok).toBe(true);
    expect(validateAction(s, 1, act('dodge', 'attack')).ok).toBe(true);
  });

  it('§15.5 prediction is allowed exactly on predictionReadyOnRound', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 3,
      p0: { predictionReadyOnRound: 3 },
    });
    expect(validateAction(s, 0, act('dodge', 'attack')).ok).toBe(true);
  });

  it('§15.5 resolveRound rejects a prediction while unavailable', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      round: 2,
      p0: { predictionReadyOnRound: 3 },
    });
    expect(rejection(() => res(s, act('dodge', 'attack'), 'dodge'))).toBe('prediction_unavailable');
  });

  it('§15.5 prediction costs action + 1 mana: validation boundary', () => {
    const lo = mk('earth_guardian', 'earth_guardian', { p0: { mana: 2 } });
    expect(validateAction(lo, 0, act('fireball', 'attack'))).toEqual({
      ok: false,
      reason: 'insufficient_mana',
    });
    expect(validateAction(lo, 0, act('fireball')).ok).toBe(true);
    const hi = mk('earth_guardian', 'earth_guardian', { p0: { mana: 3 } });
    expect(validateAction(hi, 0, act('fireball', 'attack')).ok).toBe(true);
  });

  it('§15.5 the surcharge is deducted with the action: MANA_SPENT amount = cost + 1', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('fireball', 'defence'), act('fireball'));
    expect(evs(r, 'MANA_SPENT').find((e) => e.player === 0)).toMatchObject({
      actionId: 'fireball',
      amount: 3,
      predictionSurcharge: 1,
      manaAfter: 7,
    });
    expect(evs(r, 'MANA_SPENT').find((e) => e.player === 1)).toMatchObject({
      amount: 2,
      predictionSurcharge: 0,
    });
  });

  it('§15.5 ACTION_REVEALED carries the prediction (or null)', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('dodge', 'ultimate'), 'dodge');
    const rv = evs(r, 'ACTION_REVEALED');
    expect(rv[0]?.prediction).toBe('ultimate');
    expect(rv[1]?.prediction).toBeNull();
  });

  it('§15.5 an explicit null prediction is no prediction (no surcharge)', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('dodge', null), 'dodge');
    expect(evs(r, 'MANA_SPENT')[0]?.predictionSurcharge).toBe(0);
    expect(evs(r, 'PREDICTION_RESOLVED')).toHaveLength(0);
  });

  it('§15.5 a correct guess gives +2 mana and +10 charge', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('dodge', 'defence'), 'dodge');
    expect(r.state.players[0].mana).toBe(9); // 10 - 2 - 1 + 2
    expect(r.state.players[0].ultimateCharge).toBe(10);
    expect(evs(r, 'PREDICTION_RESOLVED')).toEqual([
      {
        type: 'PREDICTION_RESOLVED',
        player: 0,
        predicted: 'defence',
        actual: 'defence',
        correct: true,
        foiledByDecoy: false,
        manaGained: 2,
        chargeGained: 10,
        readyOnRound: 1,
      },
    ]);
  });

  it('§15.5 a correct guess leaves prediction available next round', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), act('dodge', 'defence'), 'dodge');
    expect(r.state.players[0].predictionReadyOnRound).toBe(1);
  });

  it('§15.5 correct guess for every category (attack, defence, utility, ultimate)', () => {
    const cases: [ActionCategory, ActionId][] = [
      ['attack', 'khushi_steal'],
      ['defence', 'stone_wall'],
      ['utility', 'billi_summon'],
      ['ultimate', 'fake_ultimate'],
    ];
    for (const [cat, opp] of cases) {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { ultimateCharge: 100 } });
      const r = res(s, act('dodge', cat), opp, createScriptedRandom([0])); // billi_summon draws once
      expect(evs(r, 'PREDICTION_RESOLVED')[0], cat).toMatchObject({ correct: true, actual: cat });
    }
  });

  it('§15.5 a wrong guess gives no reward and locks prediction out until R + 2', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('dodge', 'attack'), 'dodge');
    expect(r.state.players[0].mana).toBe(7); // 10 - 2 - 1, no reward
    expect(r.state.players[0].ultimateCharge).toBe(0);
    expect(r.state.players[0].predictionReadyOnRound).toBe(3);
    expect(evs(r, 'PREDICTION_RESOLVED')[0]).toMatchObject({
      correct: false,
      foiledByDecoy: false,
      manaGained: 0,
      chargeGained: 0,
      readyOnRound: 3,
      predicted: 'attack',
      actual: 'defence',
    });
  });

  it('§15.5 lockout: prediction is unavailable next round and available again the round after', () => {
    const r1 = res(mk('earth_guardian', 'earth_guardian'), act('dodge', 'attack'), 'dodge');
    const r2s = start(r1.state).state;
    expect(r2s.round).toBe(2);
    expect(validateAction(r2s, 0, act('dodge', 'attack'))).toEqual({
      ok: false,
      reason: 'prediction_unavailable',
    });
    expect(validateAction(r2s, 1, act('dodge', 'attack')).ok).toBe(true);
    const r3s = { ...r2s, round: 3 };
    expect(validateAction(r3s, 0, act('dodge', 'attack')).ok).toBe(true);
  });

  it('§15.5 a wrong guess in round 5 locks out round 6 and re-opens round 7', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 5 });
    const r = res(s, act('dodge', 'attack'), 'dodge');
    expect(r.state.players[0].predictionReadyOnRound).toBe(7);
  });

  it('§15.5 the wrong guesser still pays the surcharge but no cooldown or cost changes otherwise', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), act('stone_wall', 'utility'), 'dodge');
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[0].cooldowns.stone_wall).toBe(3);
  });

  it('§15.5 both players predicting: each is evaluated independently (one right, one wrong)', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('dodge', 'attack'), act('fireball', 'defence'));
    const pr = evs(r, 'PREDICTION_RESOLVED');
    expect(pr.find((e) => e.player === 0)?.correct).toBe(true);
    expect(pr.find((e) => e.player === 1)?.correct).toBe(true);
    const r2 = res(s, act('dodge', 'attack'), act('fireball', 'attack'));
    const pr2 = evs(r2, 'PREDICTION_RESOLVED');
    expect(pr2.find((e) => e.player === 0)?.correct).toBe(true);
    expect(pr2.find((e) => e.player === 1)?.correct).toBe(false);
    expect(r2.state.players[1].predictionReadyOnRound).toBe(3);
    expect(r2.state.players[0].predictionReadyOnRound).toBe(1);
  });

  it('§15.5 both players predicting wrongly are both locked out', () => {
    const r = res(
      mk('earth_guardian', 'earth_guardian'),
      act('dodge', 'ultimate'),
      act('dodge', 'ultimate'),
    );
    expect(r.state.players[0].predictionReadyOnRound).toBe(3);
    expect(r.state.players[1].predictionReadyOnRound).toBe(3);
  });

  it('§15.5 the mana reward is capped at 10', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p1: { mana: 10 } });
    // P0 spends 0 mana net: predicted action 'banka_yadav' costs charge only; surcharge 1, reward +2.
    const t = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(t, act('banka_yadav', 'defence'), 'dodge');
    expect(r.state.players[0].mana).toBe(10); // 10 - 0 - 1 + 2 = 11 -> 10
    expect(s.players[1].mana).toBe(10);
  });

  it('§15.5 the charge reward is capped at 100', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 95 } });
    expect(res(s, act('dodge', 'defence'), 'dodge').state.players[0].ultimateCharge).toBe(100);
  });

  it('§15.5 the guess is judged against the submitted category even if the action was countered', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('counterspell', 'attack'), 'fireball');
    expect(evs(r, 'PREDICTION_RESOLVED')[0]?.correct).toBe(true);
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(1);
  });

  it('§15.5 the guess is judged against the submitted category even if the action was dodged', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('fireball', 'defence'), 'dodge');
    expect(evs(r, 'PREDICTION_RESOLVED')[0]?.correct).toBe(true);
  });

  it('§15.5 a prediction never changes damage, dodges or counters', () => {
    const base = mk('earth_guardian', 'earth_guardian');
    const plain = res(base, 'fireball', 'lightning_bolt');
    const right = res(base, act('fireball', 'attack'), act('lightning_bolt', 'attack'));
    const wrong = res(base, act('fireball', 'defence'), act('lightning_bolt', 'utility'));
    for (const r of [right, wrong]) {
      expect(evs(r, 'DAMAGE_DEALT')).toEqual(evs(plain, 'DAMAGE_DEALT'));
      expect(r.state.players[0].health).toBe(plain.state.players[0].health);
      expect(r.state.players[1].health).toBe(plain.state.players[1].health);
    }
    const d1 = res(base, act('fireball', 'defence'), act('dodge', 'attack'));
    expect(evs(d1, 'ATTACK_DODGED')).toHaveLength(1);
    const c1 = res(base, act('fireball', 'defence'), act('counterspell', 'attack'));
    expect(evs(c1, 'COUNTERSPELL_SUCCESS')).toHaveLength(1);
  });

  it('§15.5 a lethal hit is not prevented by a prediction either way', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p1: { health: 10 } });
    const r = res(s, act('fireball', 'defence'), 'stone_wall');
    expect(dmg(r, 0)?.healthDamage).toBe(0); // absorbed by Stone Wall exactly as without a prediction
  });

  it('§15.5 ultimates can carry a prediction like any other action', () => {
    const s = mk('pyromancer', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, act('inferno', 'defence'), 'stone_wall');
    expect(evs(r, 'PREDICTION_RESOLVED')[0]?.correct).toBe(true);
  });
});

describe('§15.6 Decoy Spell', () => {
  it('§15.6 Decoy Spell costs 1 mana, has cooldown 2 and no effect without an opposing prediction', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'decoy_spell', 'dodge');
    expect(r.state.players[0].mana).toBe(9);
    expect(r.state.players[0].cooldowns.decoy_spell).toBe(4); // R + cooldown + 1
    expect(totalShield(r.state.players[0])).toBe(0);
    expect(evs(r, 'DECOY_TRIGGERED')).toHaveLength(0);
  });

  it('§15.6 Decoy Spell foils a prediction that would have been right', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'decoy_spell', act('dodge', 'utility'));
    expect(evs(r, 'DECOY_TRIGGERED')).toEqual([
      { type: 'DECOY_TRIGGERED', player: 0, foiledPlayer: 1 },
    ]);
    expect(evs(r, 'PREDICTION_RESOLVED')[0]).toMatchObject({
      player: 1,
      predicted: 'utility',
      actual: 'utility',
      correct: false,
      foiledByDecoy: true,
      manaGained: 0,
      chargeGained: 0,
      readyOnRound: 3,
    });
    expect(r.state.players[1].mana).toBe(7); // 10 - 2 - 1 surcharge, no reward
    expect(r.state.players[1].ultimateCharge).toBe(0);
    expect(r.state.players[1].predictionReadyOnRound).toBe(3);
  });

  it('§15.6 Decoy Spell foils a wrong prediction too (lockout still applies)', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'decoy_spell', act('dodge', 'attack'));
    expect(evs(r, 'PREDICTION_RESOLVED')[0]?.foiledByDecoy).toBe(true);
    expect(r.state.players[1].predictionReadyOnRound).toBe(3);
  });

  it('§15.6 Decoy Spell grants an 8 shield until the end of the next round when it foils a prediction', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'decoy_spell', act('dodge', 'attack'));
    const g = evs(r, 'SHIELD_GAINED').find((e) => e.player === 0);
    expect(g).toMatchObject({ source: 'decoy_spell', amount: 8, expiresAfterRound: 2 });
    expect(totalShield(r.state.players[0])).toBe(8);
  });

  it('§15.6 Decoy Spell shield persists through the next round and expires after it', () => {
    const r1 = res(mk('earth_guardian', 'earth_guardian'), 'decoy_spell', act('dodge', 'attack'));
    const r2s = start(r1.state).state;
    expect(totalShield(r2s.players[0])).toBe(8);
    const r2 = res(r2s, 'dodge', 'khushi_steal');
    // round 3 is an event round: scripted draw (magical_eclipse)
    expect(totalShield(start(r2.state, [2]).state.players[0])).toBe(0);
  });

  it('§15.6 Decoy Spell shield protects in the round it is cast (defensive setup before damage)', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'decoy_spell', act('khushi_steal', 'attack'));
    expect(dmg(r, 1)?.absorbedByShield).toBe(6);
    expect(r.state.players[0].health).toBe(100);
  });

  it('§15.6 Decoy Spell: no shield when the opponent did not predict', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'decoy_spell', 'khushi_steal');
    expect(evs(r, 'SHIELD_GAINED')).toHaveLength(0);
  });

  it("§15.6 Decoy Spell only foils the opponent, not its own caster's prediction", () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, act('decoy_spell', 'defence'), act('dodge', 'attack'));
    const pr = evs(r, 'PREDICTION_RESOLVED');
    expect(pr.find((e) => e.player === 0)).toMatchObject({ correct: true, foiledByDecoy: false });
    expect(pr.find((e) => e.player === 1)).toMatchObject({ correct: false, foiledByDecoy: true });
  });

  it('§15.6 Decoy Spell: two decoys do not foil each other (neither predicted)', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'decoy_spell', 'decoy_spell');
    expect(evs(r, 'DECOY_TRIGGERED')).toHaveLength(0);
    expect(evs(r, 'SHIELD_GAINED')).toHaveLength(0);
  });

  it('§15.6 Decoy Spell is on cooldown for the next two rounds', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'decoy_spell', 'dodge');
    const r2s = start(r.state).state;
    expect(validateAction(r2s, 0, act('decoy_spell'))).toEqual({
      ok: false,
      reason: 'on_cooldown',
    });
    expect(validateAction({ ...r2s, round: 4 }, 0, act('decoy_spell')).ok).toBe(true);
  });
});

describe('§15.6 Fake Ultimate', () => {
  it('§15.6 Fake Ultimate requires 100 charge', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 99 } });
    expect(validateAction(s, 0, act('fake_ultimate'))).toEqual({
      ok: false,
      reason: 'insufficient_charge',
    });
    const ok = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    expect(validateAction(ok, 0, act('fake_ultimate')).ok).toBe(true);
  });

  it('§15.6 Fake Ultimate is available to every character (shared bluff)', () => {
    for (const c of [
      'pyromancer',
      'frost_witch',
      'stormcaller',
      'necromancer',
      'earth_guardian',
      'shadow_mage',
    ] as const) {
      const s = mk(c, 'earth_guardian', { p0: { ultimateCharge: 100 } });
      expect(validateAction(s, 0, act('fake_ultimate')).ok, c).toBe(true);
    }
  });

  it('§15.6 Fake Ultimate does not spend the charge and costs 1 mana', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'fake_ultimate', 'khushi_steal');
    expect(evs(r, 'ULTIMATE_SPENT')).toHaveLength(0);
    expect(r.state.players[0].ultimateCharge).toBeGreaterThanOrEqual(100);
    // 10 - 1 cost; the opponent's Khushi Steal resolves against a non-defence action and steals 2
    expect(r.state.players[0].mana).toBe(7);
  });

  it('§15.6 Fake Ultimate: the opponent defending loses 2 mana and the caster gains 2', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      p0: { mana: 5, ultimateCharge: 100 },
    });
    const r = res(s, 'fake_ultimate', 'dodge');
    expect(r.state.players[1].mana).toBe(6); // 10 - 2 (dodge) - 2
    expect(r.state.players[0].mana).toBe(6); // 5 - 1 + 2
    expect(evs(r, 'FAKE_ULTIMATE_REVEALED')).toEqual([
      { type: 'FAKE_ULTIMATE_REVEALED', player: 0, punished: true, manaDrained: 2, manaGained: 2 },
    ]);
  });

  it('§15.6 Fake Ultimate punishes every defence action', () => {
    for (const d of [
      'stone_wall',
      'dodge',
      'counterspell',
      'mountain_guard',
      'lallu_defence',
      'spell_reflection',
    ] as const) {
      const s = mk('earth_guardian', 'earth_guardian', {
        p0: { mana: 5, ultimateCharge: 100 },
      });
      const r = res(s, 'fake_ultimate', d);
      expect(evs(r, 'FAKE_ULTIMATE_REVEALED')[0]?.punished, d).toBe(true);
    }
  });

  it('§15.6 Fake Ultimate does not punish attacks, utility or ultimates', () => {
    for (const o of [
      'fireball',
      'khushi_steal',
      'billi_summon',
      'decoy_spell',
      'banka_yadav',
      'fake_ultimate',
    ] as const) {
      const s = mk('earth_guardian', 'earth_guardian', {
        p0: { mana: 5, ultimateCharge: 100 },
        p1: { ultimateCharge: 100 },
      });
      const r = res(s, 'fake_ultimate', o, createScriptedRandom([0]));
      const e = evs(r, 'FAKE_ULTIMATE_REVEALED').find((x) => x.player === 0);
      expect(e, o).toMatchObject({ punished: false, manaDrained: 0, manaGained: 0 });
    }
  });

  it("§15.6 Fake Ultimate: the drain is limited to the opponent's remaining mana", () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      p0: { mana: 5, ultimateCharge: 100 },
      p1: { mana: 3 },
    });
    const r = res(s, 'fake_ultimate', 'dodge');
    expect(r.state.players[1].mana).toBe(0); // 3 - 2 (dodge) = 1, drain min(2,1) = 1
    expect(evs(r, 'FAKE_ULTIMATE_REVEALED')[0]?.manaDrained).toBe(1);
  });

  it("§15.6 Fake Ultimate: the caster's mana gain is capped at 10", () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'fake_ultimate', 'dodge');
    expect(r.state.players[0].mana).toBe(10); // 10 - 1 + 2 -> 10
  });

  it('§15.6 Fake Ultimate has cooldown 3', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'fake_ultimate', 'khushi_steal');
    expect(r.state.players[0].cooldowns.fake_ultimate).toBe(5);
  });

  it('§15.6 Fake Ultimate is itself an ultimate-category action for predictions', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { ultimateCharge: 100 } });
    const r = res(s, 'fake_ultimate', act('dodge', 'ultimate'));
    expect(evs(r, 'PREDICTION_RESOLVED')[0]?.correct).toBe(true);
  });
});

describe('§15.6 Spell Reflection', () => {
  it('§15.6 Spell Reflection cancels a counterable direct attack and reflects 50% of base damage', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, 'spell_reflection', 'fireball');
    expect(r.state.players[0].health).toBe(100);
    expect(r.state.players[1].health).toBe(91);
    expect(evs(r, 'SPELL_REFLECTED')).toEqual([
      {
        type: 'SPELL_REFLECTED',
        player: 0,
        attacker: 1,
        reflectedActionId: 'fireball',
        damage: 9,
      },
    ]);
    expect(dmg(r, 0, 'spell_reflection')).toMatchObject({
      target: 1,
      totalDamage: 9,
      healthDamage: 9,
    });
  });

  it('§15.6 Spell Reflection costs 3 mana and starts a cooldown of 3', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'spell_reflection', 'fireball');
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[0].cooldowns.spell_reflection).toBe(5);
  });

  it("§15.6 the reflected attack's effects are cancelled (no Burning, no heal, no mana steal)", () => {
    const fire = res(mk('earth_guardian', 'earth_guardian'), 'spell_reflection', 'fireball');
    expect(evs(fire, 'STATUS_APPLIED')).toHaveLength(0);
    const drain = res(
      mk('earth_guardian', 'earth_guardian', { p1: { health: 50 } }),
      'spell_reflection',
      'shadow_drain',
    );
    expect(evs(drain, 'HEALED')).toHaveLength(0);
    expect(drain.state.players[1].health).toBe(44); // reflected 6
    const steal = res(mk('earth_guardian', 'earth_guardian'), 'spell_reflection', 'khushi_steal');
    expect(evs(steal, 'MANA_STOLEN')).toHaveLength(0);
    expect(steal.state.players[1].health).toBe(97); // reflected 3
  });

  it("§15.6 reflected damage is 50% of each attack's base damage", () => {
    const cases: [ActionId, number][] = [
      ['fireball', 9],
      ['water_surge', 6],
      ['ice_shard', 7],
      ['lightning_bolt', 10],
      ['shadow_drain', 6],
      ['khushi_steal', 3],
    ];
    for (const [a, half] of cases) {
      const r = res(mk('earth_guardian', 'earth_guardian'), 'spell_reflection', a);
      expect(evs(r, 'SPELL_REFLECTED')[0]?.damage, a).toBe(half);
    }
  });

  it('§15.6 reflected damage uses base damage, not the modified damage (Volcanic Fireball 21 -> 9)', () => {
    const s = mk('earth_guardian', 'earth_guardian', { arena: 'volcanic_crater' });
    const r = res(s, 'spell_reflection', 'fireball');
    expect(evs(r, 'SPELL_REFLECTED')[0]?.damage).toBe(9);
  });

  it('§15.6 reflected damage passes through shields', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p1: { shields: [shield(20, 5)] } });
    const r = res(s, 'spell_reflection', 'fireball');
    expect(r.state.players[1].health).toBe(91);
    expect(totalShield(r.state.players[1])).toBe(20);
    expect(dmg(r, 0, 'spell_reflection')?.absorbedByShield).toBe(0);
  });

  it('§15.6 Spell Reflection also cancels Khushi Steal and signatures (counterable)', () => {
    const s = mk('earth_guardian', 'pyromancer');
    const r = res(s, 'spell_reflection', 'flame_burst');
    expect(evs(r, 'SPELL_REFLECTED')[0]).toMatchObject({
      reflectedActionId: 'flame_burst',
      damage: 10,
    });
    expect(r.state.players[0].health).toBe(100);
  });

  it('§15.6 Spell Reflection can defeat the attacker', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p1: { health: 9 } });
    const r = res(s, 'spell_reflection', 'fireball');
    expect(r.state.players[1].health).toBe(0);
    expect(r.state.phase).toBe('finished');
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 0 });
  });

  it('§15.6 Spell Reflection against a non-attack does nothing', () => {
    for (const o of [
      'stone_wall',
      'dodge',
      'counterspell',
      'billi_summon',
      'decoy_spell',
    ] as const) {
      const r = res(
        mk('earth_guardian', 'earth_guardian'),
        'spell_reflection',
        o,
        createScriptedRandom([0]),
      );
      expect(evs(r, 'SPELL_REFLECTED'), o).toHaveLength(0);
      expect(r.state.players[0].mana, o).toBe(7);
    }
  });

  it('§15.6 reflecting a spell does not trigger Dodge/Counterspell events', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'spell_reflection', 'fireball');
    expect(evs(r, 'ATTACK_DODGED')).toHaveLength(0);
    expect(evs(r, 'COUNTERSPELL_SUCCESS')).toHaveLength(0);
  });
});

describe('§15.7 normalizeState', () => {
  function v1State(): MatchState {
    const s = structuredClone(createInitialState(['pyromancer', 'shadow_mage']));
    const loose = s as unknown as Record<string, unknown>;
    loose.rulesVersion = '1.0.1';
    delete loose.arenaId;
    delete loose.roundEvent;
    s.round = 4;
    s.players[0].health = 63;
    s.players[0].mana = 7;
    s.players[0].cooldowns = { fireball: 0, flame_burst: 6 };
    s.players[1].health = 41;
    s.players[1].hasSuccessfulDodge = true;
    s.players[1].statuses = [status('cursed', 3, 5, 0)];
    for (const p of s.players) {
      const q = p as unknown as Record<string, unknown>;
      delete q.passive;
      delete q.predictionReadyOnRound;
    }
    return s;
  }

  it('§15.7 sets arenaId moonlit_plains, roundEvent null and rulesVersion 2.1.0', () => {
    const n = normalizeState(v1State());
    expect(n.arenaId).toBe('moonlit_plains');
    expect(n.roundEvent).toBeNull();
    expect(n.rulesVersion).toBe('2.1.0');
  });

  it('§15.7 gives each player zeroed passive progress and predictionReadyOnRound 1', () => {
    const n = normalizeState(v1State());
    for (const p of n.players) {
      expect(p.passive).toEqual({ stacks: 0, unbreakableUsed: false, elusiveRound: null });
      expect(p.predictionReadyOnRound).toBe(1);
    }
  });

  it('§15.7 keeps all other state (health, mana, cooldowns, statuses, round, hasSuccessfulDodge)', () => {
    const n = normalizeState(v1State());
    expect(n.round).toBe(4);
    expect(n.players[0]).toMatchObject({
      health: 63,
      mana: 7,
      cooldowns: { fireball: 0, flame_burst: 6 },
    });
    expect(n.players[1].health).toBe(41);
    expect(n.players[1].hasSuccessfulDodge).toBe(true);
    expect(getStatus(n.players[1], 'cursed')?.expiresAfterRound).toBe(5);
    expect(n.players[0].characterId).toBe('pyromancer');
  });

  it('§15.7 is idempotent', () => {
    const once = normalizeState(v1State());
    expect(normalizeState(once)).toEqual(once);
    expect(normalizeState(normalizeState(once))).toEqual(once);
  });

  it('§15.7 does not mutate its input', () => {
    const input = v1State();
    const copy = structuredClone(input);
    normalizeState(input);
    expect(input).toEqual(copy);
  });

  it('§15.7 leaves a v2 state untouched (arena, event, passive progress preserved)', () => {
    const s = mk('pyromancer', 'earth_guardian', {
      round: 3,
      arena: 'royal_palace',
      event: ev('chaos_round'),
      p0: { passive: pass(2), predictionReadyOnRound: 5 },
    });
    s.rulesVersion = '2.0.0';
    const n = normalizeState(s);
    expect(n.arenaId).toBe('royal_palace');
    expect(n.roundEvent).toEqual({ id: 'chaos_round', element: null });
    expect(n.players[0].passive.stacks).toBe(2);
    expect(n.players[0].predictionReadyOnRound).toBe(5);
  });

  it('§15.7 a normalised v1 state continues under v2 rules (Rising Flames, prediction, Elusive)', () => {
    const n = normalizeState(v1State());
    const r = res(n, act('fireball', 'defence'), 'dodge');
    expect(evs(r, 'PREDICTION_RESOLVED')[0]?.correct).toBe(true);
    expect(r.state.players[0].predictionReadyOnRound).toBe(1);
    expect(r.state.players[0].passive.stacks).toBe(0); // dodged: no Heat
  });
});

describe('determinism and purity', () => {
  it('§15.2 startNextRound is deterministic for the same seed and state', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const s = mk('earth_guardian', 'earth_guardian', { round: 5 });
      const x = startNextRound(s, createSeededRandom(seed));
      const y = startNextRound(s, createSeededRandom(seed));
      expect(x).toEqual(y);
    }
  });

  it('§15 resolveRound is deterministic for the same seed (incl. recorded draws)', () => {
    const s = mk('stormcaller', 'stormcaller', { round: 3, event: ev('chaos_round') });
    const go = () =>
      resolveRound(
        s,
        [act('billi_summon', 'attack'), act('billi_summon')],
        createSeededRandom('v2-det'),
      );
    const a = go();
    const b = go();
    expect(a).toEqual(b);
    expect(a.randomDraws.length).toBe(2);
  });

  it('§15 resolveRound does not mutate its input state', () => {
    const s = mk('pyromancer', 'frost_witch', {
      arena: 'volcanic_crater',
      p0: { passive: pass(2) },
    });
    const copy = structuredClone(s);
    res(s, act('fireball', 'attack'), 'ice_shard');
    expect(s).toEqual(copy);
  });

  it('§15.2 startNextRound does not mutate its input state', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 2, p0: { health: 50 } });
    const copy = structuredClone(s);
    start(s, [1]);
    expect(s).toEqual(copy);
  });

  it('§15 the event draw, not resolveRound, consumes randomness for rounds 3/6/9 (resolve consumes none without Billi)', () => {
    const s = mk('earth_guardian', 'earth_guardian', { round: 3, event: ev('mana_storm') });
    expect(res(s, 'fireball', 'dodge').randomDraws).toEqual([]);
  });

  it('§15 identical event sequences for identical seeds over 12 rounds', () => {
    const seq = (seed: string) => {
      const rng = createSeededRandom(seed);
      const out: (RoundEvent | null)[] = [];
      for (let r = 1; r <= 12; r++) out.push(drawRoundEvent(r, rng));
      return out;
    };
    expect(seq('same')).toEqual(seq('same'));
    expect(seq('same').filter((e) => e !== null)).toHaveLength(4);
  });
});

describe('§15.8 reconciler additions', () => {
  it('§15.8 Unbreakable does not trigger when she lost no health in the batch', () => {
    const s = mk('earth_guardian', 'stormcaller', { p0: { health: 20 } });
    const r = res(s, 'dodge', 'fireball');
    expect(r.state.players[0].passive.unbreakableUsed).toBe(false);
  });

  it('§15.8 Stormcaller Charge is spent on a cast at 3 Charge even when dodged', () => {
    const s = mk('stormcaller', 'earth_guardian', { p0: { passive: pass(3) } });
    const r = res(s, 'lightning_bolt', 'dodge');
    expect(r.state.players[0].passive.stacks).toBe(0);
  });

  it('§15.8 Fake Ultimate drain is capped by the opponent mana', () => {
    const s = mk('earth_guardian', 'earth_guardian', {
      p0: { ultimateCharge: 100 },
      p1: { mana: 3 },
    });
    const r = res(s, 'fake_ultimate', 'dodge');
    expect(evs(r, 'FAKE_ULTIMATE_REVEALED')[0]).toMatchObject({ punished: true, manaDrained: 1 });
  });
});

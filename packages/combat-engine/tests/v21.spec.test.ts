/**
 * Black-box, spec-derived tests for rules 2.1.0 (COMBAT_RULES section 16, written from the task spec)
 * plus sections 1-15 where 2.1 does not override them. Every expected number is hand-calculated.
 * Notation: R = round, P0/P1 = player indices, EG = earth_guardian (no attack passive).
 * New 2.1 exports and fields are accessed loosely so this file compiles against any field naming
 * the spec does not pin down; see the ambiguity notes next to the affected tests.
 */
import { describe, expect, it } from 'vitest';
import * as engine from '@golu/combat-engine';
import {
  ACTION_IDS,
  ACTIONS,
  CHARACTER_IDS,
  CHARACTERS,
  CombatRuleError,
  RULES_VERSION,
  createInitialState,
  createRecordingRandom,
  createScriptedRandom,
  createSeededRandom,
  getActionAvailability,
  getStatus,
  hasStatus,
  normalizeState,
  resolveRound,
  startNextRound,
  totalShield,
  validateAction,
} from '@golu/combat-engine';
import type {
  ActionId,
  ArenaId,
  CharacterId,
  CombatEvent,
  MatchState,
  PlayerIndex,
  PlayerState,
  RandomSource,
  RoundResolution,
  ShieldInstance,
  StatusEffect,
  StatusId,
  SubmittedAction,
} from '@golu/combat-engine';

/* ---------- loose access to 2.1 additions ---------- */

type Loose = Record<string, unknown>;
interface V21Extras {
  options: { mode: 'standard' | 'quick'; turnSeconds: number | null };
  maxHealth: number;
  suddenDeath: boolean;
  hazardWarning: { hazardId: string; onRound: number } | null;
}
type V21 = MatchState & V21Extras;
type Patch = Partial<Omit<PlayerState, 'index' | 'characterId'>>;
type Mode = 'standard' | 'quick';

const ns = engine as unknown as Loose;
const createLoose = createInitialState as unknown as (
  chars: CharacterId[],
  opts: Loose,
) => MatchState;

const DRAFT_POOL = ns.DRAFT_POOL as readonly ActionId[];
const DEFAULT_SPELLBOOKS = ns.DEFAULT_SPELLBOOKS as Record<CharacterId, readonly ActionId[]>;
const isValidLoadout = ns.isValidLoadout as (loadout: readonly ActionId[]) => boolean;

/** Builds the internal auto-lock action whatever shape `hesitateAction` has. */
function hesitate(): SubmittedAction {
  const h = ns.hesitateAction;
  if (typeof h === 'function') return (h as () => SubmittedAction)();
  if (typeof h === 'string') return { actionId: h as ActionId };
  if (h !== undefined && h !== null) return h as SubmittedAction;
  return { actionId: 'hesitate' as ActionId };
}

const L: ActionId[] = [
  'fireball',
  'water_surge',
  'ice_shard',
  'lightning_bolt',
  'stone_wall',
  'dodge',
  'counterspell',
];
const L_REFL: ActionId[] = [
  'fireball',
  'water_surge',
  'ice_shard',
  'lightning_bolt',
  'stone_wall',
  'dodge',
  'spell_reflection',
];

function mk(
  c0: CharacterId,
  c1: CharacterId,
  opts: {
    round?: number;
    arena?: ArenaId;
    mode?: Mode;
    loadouts?: [ActionId[], ActionId[]];
    keepMana?: boolean;
    p0?: Patch;
    p1?: Patch;
  } = {},
): V21 {
  const s = structuredClone(
    createLoose([c0, c1], {
      arenaId: opts.arena ?? 'moonlit_plains',
      options: { mode: opts.mode ?? 'standard', turnSeconds: null },
      loadouts: opts.loadouts ?? [L, L],
    }),
  ) as V21;
  s.round = opts.round ?? 1;
  s.roundEvent = null;
  const mana = opts.keepMana ? {} : { mana: 10 };
  s.players[0] = { ...s.players[0], ...mana, ...opts.p0 };
  s.players[1] = { ...s.players[1], ...mana, ...opts.p1 };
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
function shield(amount: number, expiresAfterRound: number): ShieldInstance {
  return { amount, expiresAfterRound, source: 'stone_wall' };
}
const act = (actionId: ActionId): SubmittedAction => ({ actionId });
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
const start = (s: MatchState, values: number[] = []) =>
  startNextRound(s, createScriptedRandom(values));
const startRnd = (s: MatchState, seed = 'v21') => startNextRound(s, createSeededRandom(seed));
const of = (r: { events: readonly unknown[] }, type: string): Loose[] =>
  (r.events as Loose[]).filter((e) => e.type === type);
const types = (r: { events: readonly unknown[] }): string[] =>
  (r.events as Loose[]).map((e) => e.type as string);
function dmg(r: RoundResolution, attacker: PlayerIndex, actionId: ActionId) {
  return r.events.find(
    (e): e is Extract<CombatEvent, { type: 'DAMAGE_DEALT' }> =>
      e.type === 'DAMAGE_DEALT' && e.attacker === attacker && e.actionId === actionId,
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
const v = (s: MatchState): V21 => s;
const comboMod = (value: number) => ({ kind: 'flat', source: 'combo', value });

/* ---------- 16.7 version ---------- */

describe('§16.7 rules version', () => {
  it('RULES_VERSION is 2.2.0', () => {
    expect(RULES_VERSION).toBe('2.2.0');
  });
  it('new matches carry rulesVersion 2.2.0', () => {
    expect(mk('pyromancer', 'frost_witch').rulesVersion).toBe('2.2.0');
  });
  it('resolveRound and startNextRound keep rulesVersion 2.2.0', () => {
    const s = mk('pyromancer', 'frost_witch');
    const r = res(s, 'dodge', 'dodge');
    expect(r.state.rulesVersion).toBe('2.2.0');
    expect(startRnd(r.state).state.rulesVersion).toBe('2.2.0');
  });
});

/* ---------- 16.1 match options ---------- */

describe('§16.1 match options', () => {
  it('standard mode stores options standard/null, 100 HP, 5 mana, maxHealth 100', () => {
    const s = v(
      createLoose(['pyromancer', 'frost_witch'], {
        arenaId: 'moonlit_plains',
        options: { mode: 'standard', turnSeconds: null },
        loadouts: [L, L],
      }),
    );
    expect(s.options).toEqual({ mode: 'standard', turnSeconds: null });
    expect(s.maxHealth).toBe(100);
    for (const p of s.players) {
      expect(p.health).toBe(100);
      expect(p.mana).toBe(5);
    }
  });

  it('quick mode stores options and starts both players at 60 health, 6 mana, maxHealth 60', () => {
    const s = v(
      createLoose(['pyromancer', 'frost_witch'], {
        arenaId: 'moonlit_plains',
        options: { mode: 'quick', turnSeconds: null },
        loadouts: [L, L],
      }),
    );
    expect(s.options).toEqual({ mode: 'quick', turnSeconds: null });
    expect(s.maxHealth).toBe(60);
    for (const p of s.players) {
      expect(p.health).toBe(60);
      expect(p.mana).toBe(6);
      expect(p.ultimateCharge).toBe(0);
    }
  });

  it('turnSeconds 30 is stored in the options without changing standard values', () => {
    const s = v(
      createLoose(['pyromancer', 'frost_witch'], {
        arenaId: 'moonlit_plains',
        options: { mode: 'standard', turnSeconds: 30 },
        loadouts: [L, L],
      }),
    );
    expect(s.options).toEqual({ mode: 'standard', turnSeconds: 30 });
    expect(s.players[0].health).toBe(100);
  });

  it('quick mode can combine with a turn timer', () => {
    const s = v(
      createLoose(['pyromancer', 'frost_witch'], {
        arenaId: 'moonlit_plains',
        options: { mode: 'quick', turnSeconds: 30 },
        loadouts: [L, L],
      }),
    );
    expect(s.options).toEqual({ mode: 'quick', turnSeconds: 30 });
    expect(s.maxHealth).toBe(60);
  });

  it('quick mode doubles ultimate charge gain: 30 damage dealt+received gives 15 standard, 30 quick', () => {
    // P0 fireball (18) hits P1; P1 water_surge (12) hits P0. EG vs EG, neutral arena, even numbers.
    const std = res(mk('earth_guardian', 'earth_guardian'), 'fireball', 'water_surge');
    expect(std.state.players[0].ultimateCharge).toBe(15);
    expect(std.state.players[1].ultimateCharge).toBe(15);
    const quick = res(
      mk('earth_guardian', 'earth_guardian', { mode: 'quick' }),
      'fireball',
      'water_surge',
    );
    expect(quick.state.players[0].ultimateCharge).toBe(30);
    expect(quick.state.players[1].ultimateCharge).toBe(30);
  });

  it('quick mode charge gain reports the doubled amount in ULTIMATE_CHARGED', () => {
    const quick = res(
      mk('earth_guardian', 'earth_guardian', { mode: 'quick' }),
      'fireball',
      'water_surge',
    );
    const amounts = of(quick, 'ULTIMATE_CHARGED').map((e) => [e.player, e.amount]);
    expect(amounts).toContainEqual([0, 30]);
    expect(amounts).toContainEqual([1, 30]);
  });

  it('quick mode heals are capped by the per-match maxHealth (60), not 100', () => {
    // Round 3 Healing Spring (draw index 1 of ROUND_EVENT_IDS) heals 6; health 57 -> capped at 60.
    const s = mk('earth_guardian', 'earth_guardian', {
      mode: 'quick',
      round: 2,
      p0: { health: 57 },
      p1: { health: 40 },
    });
    const r = start(s, [1]);
    expect(r.state.roundEvent?.id).toBe('healing_spring');
    expect(r.state.players[0].health).toBe(60);
    expect(r.state.players[1].health).toBe(46);
    const amounts = of(r, 'EVENT_EFFECT').map((e) => [e.player, e.amount]);
    expect(amounts).toContainEqual([0, 3]);
    expect(amounts).toContainEqual([1, 6]);
  });

  it('standard mode heal cap is still 100', () => {
    const r = start(mk('earth_guardian', 'earth_guardian', { round: 2, p0: { health: 97 } }), [1]);
    expect(r.state.players[0].health).toBe(100);
  });

  it('quick mode does not alter damage numbers (fireball still deals 18)', () => {
    const r = res(mk('earth_guardian', 'earth_guardian', { mode: 'quick' }), 'fireball', 'dodge');
    const s2 = res(
      mk('earth_guardian', 'earth_guardian', { mode: 'quick' }),
      'fireball',
      'stone_wall',
    );
    expect(r.state.players[1].health).toBe(60);
    expect(dmg(s2, 0, 'fireball')?.totalDamage).toBe(18);
  });

  it('quick mode: an unshielded fireball takes health from 60 to 42', () => {
    const r = res(
      mk('earth_guardian', 'earth_guardian', { mode: 'quick' }),
      'fireball',
      'counterspell',
    );
    // counterspell cancels the fireball: 60 stays 60. Use water_surge as the target action for a clean hit.
    expect(r.state.players[1].health).toBe(60);
    const hit = res(
      mk('earth_guardian', 'earth_guardian', { mode: 'quick' }),
      'fireball',
      'water_surge',
    );
    expect(hit.state.players[1].health).toBe(42);
    expect(hit.state.players[0].health).toBe(48);
  });
});

/* ---------- 16.2 spellbook ---------- */

describe('§16.2 spellbook draft pool and loadouts', () => {
  const POOL: ActionId[] = [
    'fireball',
    'water_surge',
    'ice_shard',
    'lightning_bolt',
    'shadow_drain',
    'stone_wall',
    'dodge',
    'counterspell',
    'lallu_defence',
    'billi_summon',
    'khushi_steal',
    'decoy_spell',
    'fake_ultimate',
    'spell_reflection',
  ];

  it('DRAFT_POOL has exactly the 14 specified distinct actions', () => {
    expect(DRAFT_POOL).toHaveLength(14);
    expect(new Set(DRAFT_POOL).size).toBe(14);
    expect([...DRAFT_POOL].sort()).toEqual([...POOL].sort());
  });

  it('DRAFT_POOL excludes signatures, ultimates, banka_yadav and hesitate', () => {
    for (const c of CHARACTER_IDS) {
      expect(DRAFT_POOL).not.toContain(CHARACTERS[c].signature);
      expect(DRAFT_POOL).not.toContain(CHARACTERS[c].ultimate);
    }
    expect(DRAFT_POOL).not.toContain('banka_yadav');
    expect(DRAFT_POOL as readonly string[]).not.toContain('hesitate');
  });

  it('every DRAFT_POOL action exists in the action catalogue', () => {
    for (const id of DRAFT_POOL) expect(ACTION_IDS).toContain(id);
  });

  it('isValidLoadout accepts exactly 7 distinct pool actions', () => {
    expect(isValidLoadout(POOL.slice(0, 7))).toBe(true);
    expect(isValidLoadout(POOL.slice(7))).toBe(true);
    expect(isValidLoadout(L)).toBe(true);
  });

  it('isValidLoadout rejects 6 and 8 picks and the empty list', () => {
    expect(isValidLoadout(POOL.slice(0, 6))).toBe(false);
    expect(isValidLoadout(POOL.slice(0, 8))).toBe(false);
    expect(isValidLoadout([])).toBe(false);
  });

  it('isValidLoadout rejects duplicates even when the length is 7', () => {
    expect(isValidLoadout([...POOL.slice(0, 6), 'fireball'])).toBe(false);
    expect(isValidLoadout(Array<ActionId>(7).fill('fireball'))).toBe(false);
  });

  it('isValidLoadout rejects actions outside the pool (signature, ultimate, banka_yadav, hesitate)', () => {
    expect(isValidLoadout([...POOL.slice(0, 6), 'flame_burst'])).toBe(false);
    expect(isValidLoadout([...POOL.slice(0, 6), 'inferno'])).toBe(false);
    expect(isValidLoadout([...POOL.slice(0, 6), 'banka_yadav'])).toBe(false);
    expect(isValidLoadout([...POOL.slice(0, 6), 'hesitate' as ActionId])).toBe(false);
    expect(isValidLoadout([...POOL.slice(0, 6), 'not_an_action' as ActionId])).toBe(false);
  });

  it('DEFAULT_SPELLBOOKS has a valid 7-card preset for each of the 6 characters', () => {
    expect(Object.keys(DEFAULT_SPELLBOOKS).sort()).toEqual([...CHARACTER_IDS].sort());
    for (const c of CHARACTER_IDS) {
      const book = DEFAULT_SPELLBOOKS[c];
      expect(book, c).toHaveLength(7);
      expect(new Set(book).size, c).toBe(7);
      expect(isValidLoadout(book), c).toBe(true);
      for (const id of book) expect(DRAFT_POOL, `${c}:${id}`).toContain(id);
    }
  });

  it('a state built from the default spellbooks accepts all of that hand (10 actions)', () => {
    for (const c of CHARACTER_IDS) {
      const s = mk(c, 'earth_guardian', {
        loadouts: [[...DEFAULT_SPELLBOOKS[c]], [...DEFAULT_SPELLBOOKS.earth_guardian]],
        p0: { ultimateCharge: 100 },
      });
      const hand = [
        ...DEFAULT_SPELLBOOKS[c],
        CHARACTERS[c].signature,
        CHARACTERS[c].ultimate,
        'banka_yadav',
      ];
      expect(new Set(hand).size).toBe(10);
      for (const id of hand) {
        expect(validateAction(s, 0, act(id as ActionId)), `${c}:${id}`).toEqual({ ok: true });
      }
    }
  });

  it('actions outside the loadout are rejected with not_in_loadout (validateAction)', () => {
    const s = mk('pyromancer', 'frost_witch', { p0: { ultimateCharge: 100 } });
    const outside = DRAFT_POOL.filter((id) => !L.includes(id));
    expect(outside).toHaveLength(7);
    for (const id of outside) {
      expect(validateAction(s, 0, act(id)), id).toEqual({ ok: false, reason: 'not_in_loadout' });
    }
  });

  it('actions inside the loadout are accepted (validateAction)', () => {
    const s = mk('pyromancer', 'frost_witch', { p0: { ultimateCharge: 100 } });
    for (const id of L) expect(validateAction(s, 0, act(id)).ok, id).toBe(true);
  });

  it('each player is checked against their own loadout', () => {
    const s = mk('pyromancer', 'frost_witch', {
      loadouts: [
        L,
        [
          'shadow_drain',
          'khushi_steal',
          'decoy_spell',
          'billi_summon',
          'lallu_defence',
          'fake_ultimate',
          'spell_reflection',
        ],
      ],
    });
    expect(validateAction(s, 0, act('shadow_drain'))).toEqual({
      ok: false,
      reason: 'not_in_loadout',
    });
    expect(validateAction(s, 1, act('shadow_drain')).ok).toBe(true);
    expect(validateAction(s, 1, act('fireball'))).toEqual({ ok: false, reason: 'not_in_loadout' });
    expect(validateAction(s, 0, act('fireball')).ok).toBe(true);
  });

  it('the signature, the own ultimate and banka_yadav are always available outside the loadout', () => {
    for (const c of CHARACTER_IDS) {
      const s = mk(c, 'earth_guardian', { p0: { ultimateCharge: 100, mana: 10 } });
      expect(validateAction(s, 0, act(CHARACTERS[c].signature)).ok, c).toBe(true);
      expect(validateAction(s, 0, act(CHARACTERS[c].ultimate)).ok, c).toBe(true);
      expect(validateAction(s, 0, act('banka_yadav')).ok, c).toBe(true);
    }
  });

  it('another character signature is still not_your_signature, not a loadout error', () => {
    const s = mk('pyromancer', 'frost_witch');
    expect(validateAction(s, 0, act('frost_prison'))).toEqual({
      ok: false,
      reason: 'not_your_signature',
    });
  });

  it('resolveRound throws a CombatRuleError with reason not_in_loadout', () => {
    const s = mk('pyromancer', 'frost_witch');
    expect(rejection(() => res(s, 'shadow_drain', 'dodge'))).toBe('not_in_loadout');
    expect(rejection(() => res(s, 'dodge', 'khushi_steal'))).toBe('not_in_loadout');
  });

  it('getActionAvailability never offers a card outside the loadout', () => {
    const s = mk('pyromancer', 'frost_witch', { p0: { ultimateCharge: 100 } });
    const av = getActionAvailability(s, 0);
    const shadowDrain = av.find((a) => a.actionId === 'shadow_drain');
    expect(shadowDrain === undefined || !shadowDrain.available).toBe(true);
    if (shadowDrain) expect(shadowDrain.reason).toBe('not_in_loadout');
    expect(av.find((a) => a.actionId === 'fireball')?.available).toBe(true);
    expect(av.find((a) => a.actionId === 'flame_burst')?.available).toBe(true);
    expect(av.find((a) => a.actionId === 'banka_yadav')?.available).toBe(true);
  });

  it("clients can never submit 'hesitate' (validateAction rejects it)", () => {
    const s = mk('pyromancer', 'frost_witch');
    const r = validateAction(s, 0, { actionId: 'hesitate' as ActionId });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(['unknown_action', 'not_in_loadout']).toContain(r.reason);
  });

  it("'hesitate' is rejected by validateAction even for the shape built by hesitateAction", () => {
    const s = mk('pyromancer', 'frost_witch');
    expect(validateAction(s, 0, hesitate()).ok).toBe(false);
  });
});

/* ---------- 16.6 hesitate (engine side) ---------- */

describe('§16.6 hesitate (internal auto-lock)', () => {
  it('costs no mana, has no effect and changes no state on its own', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { mana: 7 }, p1: { mana: 7 } });
    const r = res(s, hesitate(), hesitate());
    expect(r.state.players[0].mana).toBe(7);
    expect(r.state.players[1].mana).toBe(7);
    expect(r.state.players[0].health).toBe(100);
    expect(r.state.players[1].health).toBe(100);
    expect(r.state.players[0].shields).toEqual([]);
    expect(r.state.outcome).toBeNull();
    expect(r.state.phase).toBe('planning');
  });

  it('is resolvable even though it is not in the loadout and not a catalogue spell', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    expect(() => res(s, hesitate(), 'dodge')).not.toThrow();
  });

  it('leaves the player defenceless against an incoming attack', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, hesitate(), 'fireball');
    expect(r.state.players[0].health).toBe(82);
    expect(r.state.players[0].mana).toBe(10);
    expect(r.state.players[1].mana).toBe(8);
  });

  it('is utility: it does not satisfy a defence prediction and never carries a prediction', () => {
    const s = mk('earth_guardian', 'earth_guardian');
    const r = res(s, hesitate(), { actionId: 'fireball', prediction: 'defence' });
    const pr = of(r, 'PREDICTION_RESOLVED');
    expect(pr).toHaveLength(1);
    expect(pr[0]).toMatchObject({
      player: 1,
      predicted: 'defence',
      actual: 'utility',
      correct: false,
    });
    expect(of(r, 'PREDICTION_RESOLVED').filter((e) => e.player === 0)).toEqual([]);
  });

  it('a hesitating player still gains the +2 mana regeneration next round', () => {
    const s = mk('earth_guardian', 'earth_guardian', { p0: { mana: 4 } });
    const r = res(s, hesitate(), hesitate());
    expect(startRnd(r.state).state.players[0].mana).toBe(6);
  });

  it('has no cooldown: it can be used on consecutive rounds', () => {
    let s: MatchState = mk('earth_guardian', 'earth_guardian');
    for (let i = 0; i < 3; i++) {
      const r = res(s, hesitate(), hesitate());
      s = startRnd(r.state).state;
    }
    expect(s.round).toBe(4);
  });
});

/* ---------- 16.3 hazards ---------- */

const HAZARDS: { arena: ArenaId; id: string }[] = [
  { arena: 'volcanic_crater', id: 'eruption' },
  { arena: 'frozen_tundra', id: 'blizzard' },
  { arena: 'haunted_forest', id: 'restless_spirits' },
  { arena: 'storm_temple', id: 'lightning_strike' },
  { arena: 'royal_palace', id: 'royal_decree' },
  { arena: 'sunken_shrine', id: 'high_tide' },
];
/** State at the end of round `round - 1`, advanced into `round` with the given scripted draws. */
function into(arena: ArenaId, round: number, draws: number[] = [], p0: Patch = {}, p1: Patch = {}) {
  return start(mk('earth_guardian', 'earth_guardian', { arena, round: round - 1, p0, p1 }), draws);
}

describe('§16.3 hazard schedule and warning', () => {
  it('every arena except moonlit_plains has one hazard with the specified id', () => {
    for (const h of HAZARDS) {
      const r = startRnd(mk('earth_guardian', 'earth_guardian', { arena: h.arena, round: 4 }));
      expect(of(r, 'HAZARD_TRIGGERED')[0]?.hazardId, h.arena).toBe(h.id);
    }
  });

  it('triggers at the start of every round divisible by 5 and on no other round', () => {
    for (const h of HAZARDS) {
      for (let round = 2; round <= 16; round++) {
        const r = startRnd(
          mk('earth_guardian', 'earth_guardian', { arena: h.arena, round: round - 1 }),
          `s${round}`,
        );
        const t = of(r, 'HAZARD_TRIGGERED');
        if (round % 5 === 0) {
          expect(t, `${h.arena} r${round}`).toHaveLength(1);
          expect(t[0]).toMatchObject({ hazardId: h.id, round });
          expect(t[0]?.effects).toBeDefined();
        } else {
          expect(t, `${h.arena} r${round}`).toHaveLength(0);
        }
      }
    }
  });

  it('warns one round earlier: HAZARD_WARNING { hazardId, onRound } and state.hazardWarning', () => {
    for (const h of HAZARDS) {
      for (const warnRound of [4, 9, 14]) {
        const r = startRnd(
          mk('earth_guardian', 'earth_guardian', { arena: h.arena, round: warnRound - 1 }),
          `w${warnRound}`,
        );
        const w = of(r, 'HAZARD_WARNING');
        expect(w, `${h.arena} r${warnRound}`).toHaveLength(1);
        expect(w[0]).toMatchObject({ hazardId: h.id, onRound: warnRound + 1 });
        expect(v(r.state).hazardWarning).toEqual({ hazardId: h.id, onRound: warnRound + 1 });
      }
    }
  });

  it('exposes no warning on other rounds, including the trigger round itself', () => {
    for (const h of HAZARDS) {
      for (const round of [2, 3, 5, 6, 7, 8, 10, 11]) {
        const r = startRnd(
          mk('earth_guardian', 'earth_guardian', { arena: h.arena, round: round - 1 }),
          `n${round}`,
        );
        expect(of(r, 'HAZARD_WARNING'), `${h.arena} r${round}`).toHaveLength(0);
        expect(v(r.state).hazardWarning ?? null, `${h.arena} r${round}`).toBeNull();
      }
    }
  });

  it('a fresh match has no hazard warning', () => {
    expect(
      v(mk('earth_guardian', 'earth_guardian', { arena: 'volcanic_crater' })).hazardWarning ?? null,
    ).toBeNull();
  });

  it('moonlit_plains never warns or triggers across rounds 1-16', () => {
    for (let round = 2; round <= 16; round++) {
      const r = startRnd(mk('earth_guardian', 'earth_guardian', { round: round - 1 }), `m${round}`);
      expect(of(r, 'HAZARD_WARNING')).toHaveLength(0);
      expect(of(r, 'HAZARD_TRIGGERED')).toHaveLength(0);
      expect(v(r.state).hazardWarning ?? null).toBeNull();
    }
  });

  it('events are ordered ROUND_STARTED, then the round event, then HAZARD_TRIGGERED', () => {
    // Round 15 is both an event round (draw 0 = mana_storm) and a hazard round (volcano: no extra draw).
    const r = into('volcanic_crater', 15, [0]);
    const t = types(r);
    expect(t[0]).toBe('ROUND_STARTED');
    expect(t.indexOf('ROUND_EVENT')).toBeGreaterThan(t.indexOf('ROUND_STARTED'));
    expect(t.indexOf('HAZARD_TRIGGERED')).toBeGreaterThan(t.lastIndexOf('EVENT_EFFECT'));
    expect(t.indexOf('HAZARD_TRIGGERED')).toBeGreaterThan(t.indexOf('ROUND_EVENT'));
  });

  it('the warning event follows ROUND_STARTED in the warning round', () => {
    const t = types(into('royal_palace', 4));
    expect(t[0]).toBe('ROUND_STARTED');
    expect(t).toContain('HAZARD_WARNING');
  });

  it('a hazard is applied after mana regeneration (mana is capped at 10 and unaffected)', () => {
    const r = into('volcanic_crater', 5, [], { mana: 9 }, { mana: 3 });
    expect(r.state.players[0].mana).toBe(10);
    expect(r.state.players[1].mana).toBe(5);
  });
});

describe('§16.3 volcanic_crater eruption', () => {
  it('deals 8 damage to both players at round 5', () => {
    const r = into('volcanic_crater', 5);
    expect(r.state.players[0].health).toBe(92);
    expect(r.state.players[1].health).toBe(92);
  });
  it('repeats on round 10 and 15 (cumulative)', () => {
    let s: MatchState = mk('earth_guardian', 'earth_guardian', {
      arena: 'volcanic_crater',
      round: 4,
    });
    s = start(s).state;
    expect(s.players[0].health).toBe(92);
    s = { ...structuredClone(s), round: 9 };
    s = start(s).state;
    expect(s.round).toBe(10);
    expect(s.players[0].health).toBe(84);
  });
  it('shields absorb first: a 5 shield leaves 3 damage on health', () => {
    const r = into('volcanic_crater', 5, [], { shields: [shield(5, 9)] });
    expect(r.state.players[0].health).toBe(97);
    expect(totalShield(r.state.players[0])).toBe(0);
    expect(r.state.players[1].health).toBe(92);
  });
  it('a 20 shield absorbs it entirely and keeps 12', () => {
    const r = into('volcanic_crater', 5, [], { shields: [shield(20, 9)] });
    expect(r.state.players[0].health).toBe(100);
    expect(totalShield(r.state.players[0])).toBe(12);
  });
  it('can never reduce health below 1 (5 -> 1)', () => {
    const r = into('volcanic_crater', 5, [], { health: 5 }, { health: 8 });
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[1].health).toBe(1);
    expect(r.state.phase).toBe('planning');
    expect(r.state.outcome).toBeNull();
  });
  it('a player already at 1 health stays at 1', () => {
    const r = into('volcanic_crater', 5, [], { health: 1 }, { health: 9 });
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[1].health).toBe(1);
  });
  it('a shield cast in the warning round (R=4) survives into round 5 and absorbs it', () => {
    const s = mk('pyromancer', 'frost_witch', { arena: 'volcanic_crater', round: 4 });
    const after = res(s, 'stone_wall', 'dodge');
    expect(after.state.players[0].shields.some((x) => x.expiresAfterRound >= 5)).toBe(true);
    const next = startRnd(after.state);
    expect(next.state.round).toBe(5);
    expect(next.state.players[0].health).toBe(100);
    expect(totalShield(next.state.players[0])).toBe(8);
    expect(next.state.players[1].health).toBe(92);
  });
  it('the volcano also reports the warning for round 5 when entering round 4', () => {
    expect(v(into('volcanic_crater', 4).state).hazardWarning).toEqual({
      hazardId: 'eruption',
      onRound: 5,
    });
  });
});

describe('§16.3 frozen_tundra blizzard', () => {
  it('both players are Frozen for this round only (expiresAfterRound = 5)', () => {
    const r = into('frozen_tundra', 5);
    for (const p of r.state.players) {
      expect(hasStatus(p, 'frozen')).toBe(true);
      expect(getStatus(p, 'frozen')?.expiresAfterRound).toBe(5);
    }
  });
  it('neither player can Dodge in that round (frozen_cannot_dodge)', () => {
    const { state } = into('frozen_tundra', 5);
    expect(validateAction(state, 0, act('dodge'))).toEqual({
      ok: false,
      reason: 'frozen_cannot_dodge',
    });
    expect(validateAction(state, 1, act('dodge'))).toEqual({
      ok: false,
      reason: 'frozen_cannot_dodge',
    });
    expect(validateAction(state, 0, act('stone_wall')).ok).toBe(true);
  });
  it('the availability list marks dodge unavailable with frozen_cannot_dodge', () => {
    const { state } = into('frozen_tundra', 5);
    const d = getActionAvailability(state, 0).find((a) => a.actionId === 'dodge');
    expect(d?.available).toBe(false);
    expect(d?.reason).toBe('frozen_cannot_dodge');
  });
  it('Frozen is gone by round 6 (it lasted only round 5)', () => {
    const r5 = into('frozen_tundra', 5).state;
    const done = res(r5, 'stone_wall', 'stone_wall');
    const r6 = startRnd(done.state).state;
    expect(r6.round).toBe(6);
    for (const p of r6.players) expect(hasStatus(p, 'frozen')).toBe(false);
  });
  it('is not applied in other rounds', () => {
    const r = into('frozen_tundra', 6, [0]);
    for (const p of r.state.players) expect(hasStatus(p, 'frozen')).toBe(false);
  });
  it('Fireball against a blizzard-Frozen target gets Melt +5 (18 + 5, tundra fire -2 = 21)', () => {
    const { state } = into('frozen_tundra', 5);
    const r = res(state, 'fireball', 'stone_wall');
    expect(dmg(r, 0, 'fireball')?.totalDamage).toBe(21);
  });
});

describe('§16.3 haunted_forest restless_spirits', () => {
  it('both players become Cursed', () => {
    const r = into('haunted_forest', 5);
    for (const p of r.state.players) {
      expect(hasStatus(p, 'cursed')).toBe(true);
      // "Cursed (2 rounds)": same duration convention as the Cursed attacks (expiresAfterRound = R + 2).
      expect(getStatus(p, 'cursed')?.expiresAfterRound).toBeGreaterThanOrEqual(6);
    }
  });
  it('does no damage and gives no shield', () => {
    const r = into('haunted_forest', 5);
    for (const p of r.state.players) {
      expect(p.health).toBe(100);
      expect(totalShield(p)).toBe(0);
    }
  });
  it('Cursed halves the next heal: Shadow-free heal via Healing Spring-like check on round 6 start', () => {
    // Cursed persists into round 6 (2 rounds), so a round-6 Healing Spring would heal 3, not 6.
    const r5 = into('haunted_forest', 5, [], { health: 50 }, { health: 50 }).state;
    const done = res(r5, 'stone_wall', 'stone_wall').state;
    const r6 = start(done, [1]);
    expect(r6.state.roundEvent?.id).toBe('healing_spring');
    expect(r6.state.players[0].health).toBe(53);
  });
});

describe('§16.3 storm_temple lightning_strike', () => {
  it('draw 0 strikes player 0 for 10', () => {
    const r = into('storm_temple', 5, [0]);
    expect(r.state.players[0].health).toBe(90);
    expect(r.state.players[1].health).toBe(100);
  });
  it('draw 1 strikes player 1 for 10', () => {
    const r = into('storm_temple', 5, [1]);
    expect(r.state.players[0].health).toBe(100);
    expect(r.state.players[1].health).toBe(90);
  });
  it('the side comes from the injected RNG and the draw is recorded (one draw, bound 2)', () => {
    const rec = createRecordingRandom(createScriptedRandom([1]));
    startNextRound(
      mk('earth_guardian', 'earth_guardian', { arena: 'storm_temple', round: 4 }),
      rec,
    );
    expect(rec.draws).toEqual([1]);
  });
  it('no draw is consumed on non-hazard, non-event rounds', () => {
    const rec = createRecordingRandom(createScriptedRandom([]));
    startNextRound(
      mk('earth_guardian', 'earth_guardian', { arena: 'storm_temple', round: 6 }),
      rec,
    );
    expect(rec.draws).toEqual([]);
  });
  it('the draw comes after the round event draw on round 15', () => {
    const rec = createRecordingRandom(createScriptedRandom([0, 1]));
    const r = startNextRound(
      mk('earth_guardian', 'earth_guardian', { arena: 'storm_temple', round: 14 }),
      rec,
    );
    expect(rec.draws).toEqual([0, 1]);
    expect(r.state.roundEvent?.id).toBe('mana_storm');
    expect(r.state.players[1].health).toBe(90);
    expect(r.state.players[0].health).toBe(100);
  });
  it('a shield absorbs the strike first (8 shield: 2 health lost)', () => {
    const r = into('storm_temple', 5, [0], { shields: [shield(8, 9)] });
    expect(r.state.players[0].health).toBe(98);
    expect(totalShield(r.state.players[0])).toBe(0);
  });
  it('cannot kill: health 7 -> 1', () => {
    const r = into('storm_temple', 5, [1], {}, { health: 7 });
    expect(r.state.players[1].health).toBe(1);
    expect(r.state.outcome).toBeNull();
  });
  it('the HAZARD_TRIGGERED effects summary is present', () => {
    const r = into('storm_temple', 5, [1]);
    expect(of(r, 'HAZARD_TRIGGERED')[0]).toMatchObject({ hazardId: 'lightning_strike', round: 5 });
  });
  it('is deterministic for a given seed', () => {
    const a = startRnd(
      mk('earth_guardian', 'earth_guardian', { arena: 'storm_temple', round: 9 }),
      'zz',
    );
    const b = startRnd(
      mk('earth_guardian', 'earth_guardian', { arena: 'storm_temple', round: 9 }),
      'zz',
    );
    expect(a).toEqual(b);
  });
});

describe('§16.3 royal_palace royal_decree', () => {
  it('both players gain exactly 8 shield (the +4 arena bonus does not apply)', () => {
    const r = into('royal_palace', 5);
    for (const p of r.state.players) expect(totalShield(p)).toBe(8);
  });
  it('the shield lasts until the end of the next round (expiresAfterRound = 6)', () => {
    const r = into('royal_palace', 5);
    for (const p of r.state.players) {
      expect(p.shields.some((x) => x.amount === 8 && x.expiresAfterRound === 6)).toBe(true);
    }
  });
  it('it absorbs a round-5 attack (fireball 18 against 8 shield leaves 10 health damage)', () => {
    const { state } = into('royal_palace', 5);
    const r = res(state, 'fireball', 'dodge');
    expect(r.state.players[0].health).toBe(100);
    const dodged = res(state, 'water_surge', 'stone_wall');
    expect(dmg(dodged, 0, 'water_surge')?.absorbedByShield).toBeGreaterThanOrEqual(8);
  });
  it('does no damage', () => {
    const r = into('royal_palace', 5);
    expect(r.state.players[0].health).toBe(100);
    expect(r.state.players[1].health).toBe(100);
  });
});

describe('§16.3 sunken_shrine high_tide', () => {
  it('both players become Soaked', () => {
    const r = into('sunken_shrine', 5);
    for (const p of r.state.players) expect(hasStatus(p, 'soaked')).toBe(true);
  });
  it('Soaked makes Lightning stronger in that round (20 + 5 + 2 shrine = 27)', () => {
    const { state } = into('sunken_shrine', 5);
    const r = res(state, 'lightning_bolt', 'stone_wall');
    expect(dmg(r, 0, 'lightning_bolt')?.totalDamage).toBe(27);
  });
  it('does no damage', () => {
    const r = into('sunken_shrine', 5);
    expect(r.state.players[1].health).toBe(100);
  });
});

/* ---------- 16.4 combos ---------- */

describe('§16.4 element combos', () => {
  const burning = (src: PlayerIndex = 0) => [status('burning', 0, 5, src)];
  const soaked = (src: PlayerIndex = 0) => [status('soaked', 0, 5, src)];
  const comboEvent = (r: RoundResolution) => of(r, 'COMBO_TRIGGERED');

  describe('Overload (Lightning vs Burning)', () => {
    it('Lightning Bolt against Burning deals 20 + 5 = 25 with a combo modifier', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'lightning_bolt', 'stone_wall');
      const e = dmg(r, 0, 'lightning_bolt');
      expect(e?.totalDamage).toBe(25);
      expect(e?.modifiers).toContainEqual(comboMod(5));
    });
    it('emits COMBO_TRIGGERED { attacker, target, combo, bonus }', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'lightning_bolt', 'stone_wall');
      expect(comboEvent(r)).toEqual([
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'overload', bonus: 5 },
      ]);
    });
    it('consumes Burning', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'lightning_bolt', 'stone_wall');
      expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
      expect(of(r, 'STATUS_REMOVED')).toContainEqual({
        type: 'STATUS_REMOVED',
        player: 1,
        status: 'burning',
        reason: 'consumed',
      });
    });
    it('applies to signatures (Chain Spark 22 + 5)', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: burning() } });
      expect(dmg(res(s, 'chain_spark', 'stone_wall'), 0, 'chain_spark')?.totalDamage).toBe(27);
    });
    it('applies to ultimates (Thunder God 30 + 5)', () => {
      const s = mk('stormcaller', 'earth_guardian', {
        p0: { ultimateCharge: 100 },
        p1: { statuses: burning() },
      });
      const r = res(s, 'thunder_god', 'stone_wall');
      expect(dmg(r, 0, 'thunder_god')?.totalDamage).toBe(35);
      expect(comboEvent(r)[0]).toMatchObject({ combo: 'overload', bonus: 5 });
    });
    it('stacks with Shock (Lightning vs Soaked): 20 + 5 + 5 = 30, both statuses consumed', () => {
      const s = mk('stormcaller', 'earth_guardian', {
        p1: { statuses: [...burning(), ...soaked()] },
      });
      const r = res(s, 'lightning_bolt', 'stone_wall');
      expect(dmg(r, 0, 'lightning_bolt')?.totalDamage).toBe(30);
      expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
      expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
    });
    it('stacks with the arena bonus (storm_temple +3): 20 + 3 + 5 = 28', () => {
      const s = mk('stormcaller', 'earth_guardian', {
        arena: 'storm_temple',
        p1: { statuses: burning() },
      });
      expect(dmg(res(s, 'lightning_bolt', 'stone_wall'), 0, 'lightning_bolt')?.totalDamage).toBe(
        28,
      );
    });
    it('does nothing if the target is not Burning', () => {
      const s = mk('stormcaller', 'earth_guardian');
      const r = res(s, 'lightning_bolt', 'stone_wall');
      expect(dmg(r, 0, 'lightning_bolt')?.totalDamage).toBe(20);
      expect(comboEvent(r)).toEqual([]);
    });
    it('does nothing if the attack is dodged; Burning is not consumed', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'lightning_bolt', 'dodge');
      expect(comboEvent(r)).toEqual([]);
      expect(hasStatus(r.state.players[1], 'burning')).toBe(true);
    });
    it('does nothing if the attack is countered', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'lightning_bolt', 'counterspell');
      expect(comboEvent(r)).toEqual([]);
      expect(hasStatus(r.state.players[1], 'burning')).toBe(true);
    });
    it('does not trigger for a non-Lightning attack (Fireball vs Burning stays 18)', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'fireball', 'stone_wall');
      expect(dmg(r, 0, 'fireball')?.totalDamage).toBe(18);
      expect(comboEvent(r)).toEqual([]);
    });
  });

  describe('Shatter (Ice vs Soaked)', () => {
    it('Ice Shard against Soaked deals 14 + 5 = 19', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: soaked() } });
      const r = res(s, 'ice_shard', 'stone_wall');
      const e = dmg(r, 0, 'ice_shard');
      expect(e?.totalDamage).toBe(19);
      expect(e?.modifiers).toContainEqual(comboMod(5));
    });
    it('emits COMBO_TRIGGERED shatter with bonus 5', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: soaked() } });
      expect(comboEvent(res(s, 'ice_shard', 'stone_wall'))).toEqual([
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'shatter', bonus: 5 },
      ]);
    });
    it('consumes Soaked but still applies Frozen', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: soaked() } });
      const r = res(s, 'ice_shard', 'stone_wall');
      expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
      expect(hasStatus(r.state.players[1], 'frozen')).toBe(true);
    });
    it('applies to signatures (Frost Prison 10 + 5 = 15)', () => {
      const s = mk('frost_witch', 'earth_guardian', { p1: { statuses: soaked() } });
      expect(dmg(res(s, 'frost_prison', 'stone_wall'), 0, 'frost_prison')?.totalDamage).toBe(15);
    });
    it('applies to ultimates (Absolute Zero 22 + 5 = 27)', () => {
      const s = mk('frost_witch', 'earth_guardian', {
        p0: { ultimateCharge: 100 },
        p1: { statuses: soaked() },
      });
      const r = res(s, 'absolute_zero', 'stone_wall');
      expect(dmg(r, 0, 'absolute_zero')?.totalDamage).toBe(27);
      expect(comboEvent(r)[0]).toMatchObject({ combo: 'shatter', bonus: 5 });
    });
    it('stacks with the arena bonus and Frozen Focus (tundra +3, vs Frozen +3): 14 + 3 + 3 + 5 = 25', () => {
      const s = mk('frost_witch', 'earth_guardian', {
        arena: 'frozen_tundra',
        p1: { statuses: [...soaked(), status('frozen', 0, 5, 0)] },
      });
      expect(dmg(res(s, 'ice_shard', 'stone_wall'), 0, 'ice_shard')?.totalDamage).toBe(25);
    });
    it('does nothing if the target is not Soaked', () => {
      const s = mk('earth_guardian', 'earth_guardian');
      const r = res(s, 'ice_shard', 'stone_wall');
      expect(dmg(r, 0, 'ice_shard')?.totalDamage).toBe(14);
      expect(comboEvent(r)).toEqual([]);
    });
    it('does nothing if dodged; Soaked remains', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: soaked() } });
      const r = res(s, 'ice_shard', 'dodge');
      expect(comboEvent(r)).toEqual([]);
      expect(hasStatus(r.state.players[1], 'soaked')).toBe(true);
    });
  });

  describe('Steam (Water vs Burning)', () => {
    it('Water Surge against Burning deals 12 + 5 = 17 with a combo modifier', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'water_surge', 'stone_wall');
      const e = dmg(r, 0, 'water_surge');
      expect(e?.totalDamage).toBe(17);
      expect(e?.modifiers).toContainEqual(comboMod(5));
    });
    it('emits COMBO_TRIGGERED steam with bonus 5', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: burning() } });
      expect(comboEvent(res(s, 'water_surge', 'stone_wall'))).toEqual([
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'steam', bonus: 5 },
      ]);
    });
    it("removes the target's Burning, and Soaked is still applied", () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'water_surge', 'stone_wall');
      expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
      expect(hasStatus(r.state.players[1], 'soaked')).toBe(true);
    });
    it("also cleanses the caster's own Burning (Water Surge's own effect)", () => {
      const s = mk('earth_guardian', 'earth_guardian', {
        p0: { statuses: burning(1) },
        p1: { statuses: burning(0) },
      });
      const r = res(s, 'water_surge', 'stone_wall');
      expect(hasStatus(r.state.players[0], 'burning')).toBe(false);
      expect(hasStatus(r.state.players[1], 'burning')).toBe(false);
    });
    it('stacks with the arena bonus (sunken_shrine +3): 12 + 5 + 3 = 20', () => {
      const s = mk('earth_guardian', 'earth_guardian', {
        arena: 'sunken_shrine',
        p1: { statuses: burning() },
      });
      expect(dmg(res(s, 'water_surge', 'stone_wall'), 0, 'water_surge')?.totalDamage).toBe(20);
    });
    it('does nothing if the target is not Burning (Water Surge stays 12)', () => {
      const s = mk('earth_guardian', 'earth_guardian');
      const r = res(s, 'water_surge', 'stone_wall');
      expect(dmg(r, 0, 'water_surge')?.totalDamage).toBe(12);
      expect(comboEvent(r)).toEqual([]);
    });
    it('does nothing if countered; Burning is kept', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: burning() } });
      const r = res(s, 'water_surge', 'counterspell');
      expect(comboEvent(r)).toEqual([]);
      expect(hasStatus(r.state.players[1], 'burning')).toBe(true);
    });
  });

  describe('interactions and snapshot', () => {
    it('Fireball vs Frozen is the Melt combo: flat +5 (18 + 5 = 23), no percent bonus', () => {
      const s = mk('earth_guardian', 'earth_guardian', {
        p1: { statuses: [status('frozen', 0, 5, 0)] },
      });
      const r = res(s, 'fireball', 'stone_wall');
      expect(dmg(r, 0, 'fireball')?.totalDamage).toBe(23);
      expect(comboEvent(r)).toEqual([
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'melt', bonus: 5 },
      ]);
      expect(hasStatus(r.state.players[1], 'frozen')).toBe(false);
    });
    it('Lightning vs Soaked is the Shock combo: flat +5 and Soaked is consumed', () => {
      const s = mk('stormcaller', 'earth_guardian', { p1: { statuses: soaked() } });
      const r = res(s, 'lightning_bolt', 'stone_wall');
      expect(dmg(r, 0, 'lightning_bolt')?.totalDamage).toBe(25);
      expect(comboEvent(r)).toEqual([
        { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'shock', bonus: 5 },
      ]);
      expect(hasStatus(r.state.players[1], 'soaked')).toBe(false);
    });
    it('combo bonuses use the pre-damage snapshot: simultaneous attacks both see the old statuses', () => {
      // P0 Water Surge cleanses its own Burning; P1 Lightning still sees P0 Burning in the snapshot.
      const s = mk('earth_guardian', 'stormcaller', {
        p0: { statuses: burning(1) },
        p1: { statuses: burning(0) },
      });
      const r = res(s, 'water_surge', 'lightning_bolt');
      expect(dmg(r, 0, 'water_surge')?.totalDamage).toBe(17);
      expect(dmg(r, 1, 'lightning_bolt')?.totalDamage).toBe(25);
      expect(
        comboEvent(r)
          .map((e) => e.combo)
          .sort(),
      ).toEqual(['overload', 'steam']);
    });
    it('each combo bonus is a flat modifier with source combo (percent modifiers unaffected)', () => {
      const s = mk('earth_guardian', 'earth_guardian', { p1: { statuses: soaked() } });
      const mods = dmg(res(s, 'ice_shard', 'stone_wall'), 0, 'ice_shard')?.modifiers ?? [];
      const combo = mods.filter((m) => (m as Loose).source === 'combo');
      expect(combo).toEqual([comboMod(5)]);
    });
  });
});

/* ---------- 16.5 sudden death ---------- */

describe('§16.5 sudden death', () => {
  const dKO = (extra: { mode?: Mode; round?: number } = {}) =>
    mk('pyromancer', 'earth_guardian', {
      ...extra,
      p0: { health: 5 },
      p1: { health: 5 },
    });
  const sd = (p0Health: number, p1Health: number, p0: Patch = {}, p1: Patch = {}) => {
    const s = mk('pyromancer', 'earth_guardian', {
      p0: { health: p0Health, ...p0 },
      p1: { health: p1Health, ...p1 },
    });
    s.suddenDeath = true;
    return s;
  };

  it('a double KO does not end the match: outcome null, phase planning', () => {
    const r = res(dKO(), 'fireball', 'fireball');
    expect(r.state.outcome).toBeNull();
    expect(r.state.phase).toBe('planning');
    expect(types(r)).not.toContain('MATCH_ENDED');
  });
  it('sets both players to 1 health and sets suddenDeath', () => {
    const r = res(dKO(), 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[1].health).toBe(1);
    expect(v(r.state).suddenDeath).toBe(true);
  });
  it('emits SUDDEN_DEATH { round }', () => {
    const r = res(dKO({ round: 4 }), 'fireball', 'fireball');
    expect(of(r, 'SUDDEN_DEATH')).toEqual([{ type: 'SUDDEN_DEATH', round: 4 }]);
  });
  it('removes all shields, including shields that survived the round', () => {
    // P1 holds a 30 shield that reflected damage (9) bypasses; P0 dies from the Burning tick (3 health).
    const s = mk('pyromancer', 'earth_guardian', {
      loadouts: [L_REFL, L],
      p0: { health: 3, statuses: [status('burning', 0, 3, 1)] },
      p1: { health: 5, shields: [shield(30, 9)] },
    });
    const r = res(s, 'spell_reflection', 'fireball');
    expect(v(r.state).suddenDeath).toBe(true);
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[1].health).toBe(1);
    expect(r.state.players[0].shields).toEqual([]);
    expect(r.state.players[1].shields).toEqual([]);
  });
  it('play continues: the next round starts normally with 1 health each and suddenDeath kept', () => {
    const r = res(dKO(), 'fireball', 'fireball');
    const next = startRnd(r.state);
    expect(next.state.round).toBe(2);
    expect(next.state.phase).toBe('planning');
    expect(next.state.players[0].health).toBe(1);
    expect(next.state.players[1].health).toBe(1);
    expect(v(next.state).suddenDeath).toBe(true);
  });
  it('works in quick mode too (health resets to 1, not to maxHealth)', () => {
    const s = mk('pyromancer', 'earth_guardian', {
      mode: 'quick',
      p0: { health: 5 },
      p1: { health: 5 },
    });
    const r = res(s, 'fireball', 'fireball');
    expect(r.state.players[0].health).toBe(1);
    expect(r.state.players[1].health).toBe(1);
  });
  it('is not entered when only one player reaches 0: the other wins as usual', () => {
    const r = res(
      mk('earth_guardian', 'earth_guardian', { p1: { health: 5 } }),
      'fireball',
      'water_surge',
    );
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 0 });
    expect(v(r.state).suddenDeath).toBeFalsy();
    expect(of(r, 'SUDDEN_DEATH')).toEqual([]);
  });
  it('is not entered when nobody reaches 0', () => {
    const r = res(mk('earth_guardian', 'earth_guardian'), 'fireball', 'fireball');
    expect(v(r.state).suddenDeath).toBeFalsy();
    expect(r.state.outcome).toBeNull();
  });
  it('a fresh match is not in sudden death', () => {
    expect(v(mk('pyromancer', 'earth_guardian')).suddenDeath).toBe(false);
  });
  it('in sudden death, if exactly one reaches 0 the other wins', () => {
    const r = res(
      sd(1, 1, { ultimateCharge: 0 }, { ultimateCharge: 100 }),
      'counterspell',
      'banka_yadav',
    );
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 1 });
    expect(r.state.phase).toBe('finished');
  });
  it('a second double KO: the player who dealt more health damage this round wins (P0)', () => {
    // P0 (health 8) banka hits P1 (health 20): dealt 20 (capped by health). P1's banka hits P0: dealt 8.
    const s = sd(8, 20, { ultimateCharge: 100 }, { ultimateCharge: 100 });
    const r = res(s, 'banka_yadav', 'banka_yadav');
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 0 });
    expect(r.state.phase).toBe('finished');
    expect(of(r, 'MATCH_ENDED')).toHaveLength(1);
  });
  it('the mirror case is won by P1', () => {
    const s = sd(20, 8, { ultimateCharge: 100 }, { ultimateCharge: 100 });
    const r = res(s, 'banka_yadav', 'banka_yadav');
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 1 });
  });
  it('only this round counts: earlier cumulative damage does not decide it', () => {
    const base = sd(8, 20, { ultimateCharge: 100 }, { ultimateCharge: 100 });
    const stats1 = { ...base.players[1].stats, damageDealt: 900 };
    base.players[1] = { ...base.players[1], stats: stats1 };
    const r = res(base, 'banka_yadav', 'banka_yadav');
    expect(r.state.outcome).toEqual({ kind: 'win', winner: 0 });
  });
  it('a second double KO with equal health damage is a draw', () => {
    const s = sd(10, 10, { ultimateCharge: 100 }, { ultimateCharge: 100 });
    const r = res(s, 'banka_yadav', 'banka_yadav');
    expect(r.state.outcome).toEqual({ kind: 'draw' });
    expect(r.state.phase).toBe('finished');
  });
  it('a double KO in sudden death does not re-enter sudden death or emit SUDDEN_DEATH again', () => {
    const r = res(
      sd(10, 10, { ultimateCharge: 100 }, { ultimateCharge: 100 }),
      'banka_yadav',
      'banka_yadav',
    );
    expect(of(r, 'SUDDEN_DEATH')).toEqual([]);
    expect(r.state.players[0].health).toBe(0);
    expect(r.state.players[1].health).toBe(0);
  });
  it('full flow: double KO, next round, then a final double KO decided by damage', () => {
    const first = res(dKO(), 'fireball', 'fireball');
    const next = startRnd(first.state).state;
    const armed = structuredClone(next);
    armed.players[0].ultimateCharge = 100;
    armed.players[1].ultimateCharge = 100;
    armed.players[0].mana = 10;
    armed.players[1].mana = 10;
    const r = res(armed, 'banka_yadav', 'banka_yadav');
    // Both at 1 health: each dealt 1 health damage, so equal -> draw.
    expect(r.state.outcome).toEqual({ kind: 'draw' });
  });
});

/* ---------- 16.2/16.7 normalizeState ---------- */

describe('§16.7 normalizeState from a 2.0.0 state', () => {
  function v20(): MatchState {
    const s = mk('pyromancer', 'shadow_mage', { arena: 'moonlit_plains', round: 4 });
    const loose = s as unknown as Loose;
    loose.rulesVersion = '2.0.0';
    for (const k of [
      'options',
      'maxHealth',
      'suddenDeath',
      'hazardWarning',
      'loadout',
      'loadouts',
    ]) {
      Reflect.deleteProperty(loose, k);
    }
    for (const p of s.players) {
      delete (p as unknown as Loose).loadout;
      delete (p as unknown as Loose).loadouts;
    }
    s.players[0].health = 63;
    s.players[1].health = 41;
    s.players[0].mana = 7;
    return s;
  }
  const norm = (s: MatchState) => normalizeState(s);

  it('sets rulesVersion 2.2.0, options standard/null and maxHealth 100', () => {
    const n = v(norm(v20()));
    expect(n.rulesVersion).toBe('2.2.0');
    expect(n.options).toEqual({ mode: 'standard', turnSeconds: null });
    expect(n.maxHealth).toBe(100);
  });
  it('has no hazard warning and no sudden death', () => {
    const n = v(norm(v20()));
    expect(n.hazardWarning ?? null).toBeNull();
    expect(n.suddenDeath).toBeFalsy();
  });
  it('keeps the rest of the state intact', () => {
    const n = norm(v20());
    expect(n.round).toBe(4);
    expect(n.players[0]).toMatchObject({ health: 63, mana: 7, characterId: 'pyromancer' });
    expect(n.players[1].health).toBe(41);
    expect(n.arenaId).toBe('moonlit_plains');
  });
  it('gives an unrestricted loadout: every pool action, signature, ultimate and banka are valid', () => {
    const n = norm(v20());
    n.players[0].ultimateCharge = 100;
    n.players[0].mana = 10;
    for (const id of [...DRAFT_POOL, 'flame_burst', 'inferno', 'banka_yadav'] as ActionId[]) {
      expect(validateAction(n, 0, act(id)), id).toEqual({ ok: true });
    }
    expect(validateAction(n, 0, act('shadow_curse'))).toEqual({
      ok: false,
      reason: 'not_your_signature',
    });
  });
  it('is idempotent', () => {
    const once = norm(v20());
    expect(norm(once)).toEqual(once);
  });
  it('resolveRound and startNextRound accept a 2.0.0 state transparently', () => {
    const r = res(v20(), 'fireball', 'dodge');
    expect(r.state.rulesVersion).toBe('2.2.0');
    expect(v(r.state).options).toEqual({ mode: 'standard', turnSeconds: null });
    expect(startRnd(r.state).state.rulesVersion).toBe('2.2.0');
  });
  it('a 2.0.0 state in a hazard arena has no warning state at normalisation time', () => {
    const s = v20();
    (s as unknown as Loose).arenaId = 'volcanic_crater';
    expect(v(norm(s)).hazardWarning ?? null).toBeNull();
  });
});

/* ---------- determinism ---------- */

describe('§16 determinism', () => {
  function play(seed: string, mode: Mode, arena: ArenaId) {
    const rng = createSeededRandom(`${seed}:play`);
    const pick = createSeededRandom(`${seed}:pick`);
    let s: MatchState = createLoose(['stormcaller', 'pyromancer'], {
      arenaId: arena,
      options: { mode, turnSeconds: null },
      loadouts: [DEFAULT_SPELLBOOKS.stormcaller, DEFAULT_SPELLBOOKS.pyromancer],
    });
    const log: unknown[] = [];
    for (let i = 0; i < 60 && s.phase !== 'finished'; i++) {
      const choose = (p: PlayerIndex): ActionId => {
        const ok = getActionAvailability(s, p).filter((a) => a.available);
        return ok[pick.nextInt(ok.length)]?.actionId ?? 'dodge';
      };
      const rec = createRecordingRandom(rng);
      const before = JSON.stringify(s);
      const r = resolveRound(s, [act(choose(0)), act(choose(1))], rec);
      expect(JSON.stringify(s), 'input state must not be mutated').toBe(before);
      log.push(r.events, r.randomDraws);
      s = r.state;
      if (s.phase === 'finished') break;
      const n = startNextRound(s, createRecordingRandom(rng));
      log.push(n.events);
      s = n.state;
    }
    return { s, log };
  }

  it('the same seed gives identical states and events (standard, every arena)', () => {
    for (const arena of ['moonlit_plains', ...HAZARDS.map((h) => h.arena)] as ArenaId[]) {
      const a = play('det', 'standard', arena);
      const b = play('det', 'standard', arena);
      expect(a.s, arena).toEqual(b.s);
      expect(a.log, arena).toEqual(b.log);
    }
  });
  it('the same seed gives identical results in quick mode', () => {
    expect(play('q', 'quick', 'storm_temple')).toEqual(play('q', 'quick', 'storm_temple'));
  });
  it('different seeds can diverge in the storm temple (RNG side drives lightning_strike)', () => {
    const sides = new Set<number>();
    for (let i = 0; i < 24; i++) {
      const r = startRnd(
        mk('earth_guardian', 'earth_guardian', { arena: 'storm_temple', round: 4 }),
        `d${i}`,
      );
      sides.add(r.state.players[0].health < 100 ? 0 : 1);
    }
    expect(sides.size).toBe(2);
  });
  it('the catalogue still knows every original action (no 2.0 action was removed)', () => {
    for (const id of ACTION_IDS) expect(ACTIONS[id].id).toBe(id);
  });
});

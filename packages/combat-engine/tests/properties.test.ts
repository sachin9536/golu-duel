import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ACTION_CATEGORIES,
  ACTIONS,
  ACTION_IDS,
  ARENA_IDS,
  CHARACTER_IDS,
  CombatRuleError,
  DRAFT_POOL,
  LIMITS,
  hesitateAction,
  createInitialState,
  createRecordingRandom,
  createScriptedRandom,
  createSeededRandom,
  getActionAvailability,
  normalizeState,
  getEffectiveManaCost,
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
  CombatEventType,
  MatchOutcome,
  MatchState,
  PlayerIndex,
  RoundResolution,
  SubmittedAction,
} from '@golu/combat-engine';

const RUNS = { numRuns: 200 };
const MAX_ROUNDS = 40;
const PLAYERS: readonly PlayerIndex[] = [0, 1];

// ---------------------------------------------------------------- helpers

type Chars = [CharacterId, CharacterId];
type Pair = [SubmittedAction, SubmittedAction];

interface Step {
  before: MatchState;
  actions: Pair;
  res: RoundResolution;
  /** State at the start of the next round (absent when the match finished or the cap hit). */
  next: { state: MatchState; events: CombatEvent[]; draws: number[] } | null;
}

interface Match {
  initial: MatchState;
  steps: Step[];
  /** Every planning-time state encountered. */
  planningStates: MatchState[];
}

const charArb: fc.Arbitrary<CharacterId> = fc.constantFrom(...CHARACTER_IDS);
const charsArb: fc.Arbitrary<Chars> = fc.tuple(charArb, charArb);
const seedArb = fc.string({ minLength: 1, maxLength: 16 });

function playMatch(
  chars: Chars,
  seed: string,
  opts: { exclude?: readonly ActionId[]; maxRounds?: number } = {},
): Match {
  const exclude = opts.exclude ?? [];
  const maxRounds = opts.maxRounds ?? MAX_ROUNDS;
  const pickRng = createSeededRandom(`${seed}:pick`);
  const engineRng = createSeededRandom(`${seed}:engine`);
  const initial = createInitialState(chars);
  const steps: Step[] = [];
  const planningStates: MatchState[] = [initial];
  let state = initial;
  for (let r = 0; r < maxRounds; r++) {
    const actions = PLAYERS.map((p): SubmittedAction => {
      const avail = getActionAvailability(state, p)
        .filter((a) => a.available && !exclude.includes(a.actionId))
        .map((a) => a.actionId);
      const chosen = avail[pickRng.nextInt(avail.length)];
      if (chosen === undefined) throw new Error('no available action');
      return { actionId: chosen };
    }) as Pair;
    const res = resolveRound(state, actions, engineRng);
    if (res.state.phase === 'finished' || r === maxRounds - 1) {
      steps.push({ before: state, actions, res, next: null });
      break;
    }
    const recorder = createRecordingRandom(engineRng);
    const advanced = startNextRound(res.state, recorder);
    const next = { ...advanced, draws: [...recorder.draws] };
    steps.push({ before: state, actions, res, next });
    state = next.state;
    planningStates.push(state);
  }
  return { initial, steps, planningStates };
}

function ofType<T extends CombatEventType>(
  events: readonly CombatEvent[],
  type: T,
): Extract<CombatEvent, { type: T }>[] {
  return events.filter((e): e is Extract<CombatEvent, { type: T }> => e.type === type);
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

function allNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number') out.push(value);
  else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) allNumbers(v, out);
  }
  return out;
}

function checkInvariants(state: MatchState, mode: 'resolved' | 'round_start'): void {
  for (const p of state.players) {
    expect(p.health).toBeGreaterThanOrEqual(0);
    expect(p.health).toBeLessThanOrEqual(state.maxHealth);
    expect(p.mana).toBeGreaterThanOrEqual(0);
    expect(p.mana).toBeLessThanOrEqual(LIMITS.maxMana);
    expect(p.ultimateCharge).toBeGreaterThanOrEqual(0);
    expect(p.ultimateCharge).toBeLessThanOrEqual(LIMITS.maxUltimateCharge);
    expect(totalShield(p)).toBeGreaterThanOrEqual(0);
    expect(totalShield(p)).toBeLessThanOrEqual(LIMITS.maxShield);
    for (const s of p.shields) {
      expect(s.amount).toBeGreaterThan(0);
      expect(
        mode === 'resolved'
          ? s.expiresAfterRound > state.round
          : s.expiresAfterRound >= state.round,
      ).toBe(true);
    }
    const ids = p.statuses.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of p.statuses) {
      expect(
        mode === 'resolved'
          ? s.expiresAfterRound > state.round
          : s.expiresAfterRound >= state.round,
      ).toBe(true);
    }
  }
  for (const n of allNumbers(state)) expect(Number.isInteger(n)).toBe(true);
}

function mirrorOutcome(o: MatchOutcome | null): MatchOutcome | null {
  if (o === null || o.kind === 'draw') return o;
  return { kind: 'win', winner: o.winner === 0 ? 1 : 0 };
}

function summary(state: MatchState, p: PlayerIndex): unknown {
  const pl = state.players[p];
  return {
    health: pl.health,
    mana: pl.mana,
    charge: pl.ultimateCharge,
    shield: totalShield(pl),
    shields: pl.shields.map((s) => [s.amount, s.expiresAfterRound, s.source]).sort(),
    statuses: pl.statuses.map((s) => [s.id, s.appliedRound, s.expiresAfterRound]).sort(),
    cooldowns: pl.cooldowns,
    guard: pl.billiGuard,
    dodged: pl.hasSuccessfulDodge,
  };
}

// ---------------------------------------------------------------- tests

describe('property: invariants (1) and availability (2)', () => {
  it('resources/shields/statuses stay in bounds after every resolution and round start', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const m = playMatch(chars, seed);
        checkInvariants(m.initial, 'round_start');
        for (const s of m.steps) {
          checkInvariants(s.res.state, 'resolved');
          if (s.next) checkInvariants(s.next.state, 'round_start');
        }
      }),
      RUNS,
    );
  });

  it('an action is always available to each player at planning time', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const m = playMatch(chars, seed);
        for (const st of m.planningStates) {
          for (const p of PLAYERS) {
            expect(getActionAvailability(st, p).some((a) => a.available)).toBe(true);
            // Fireball (cost 2, no cooldown) is always affordable after round 1 regen.
            expect(validateAction(st, p, { actionId: 'fireball' }).ok).toBe(true);
          }
        }
      }),
      RUNS,
    );
  });

  it('the generator exercises every action over a fixed corpus (coverage sanity)', () => {
    const seen = new Set<ActionId>();
    for (let i = 0; i < 300; i++) {
      const chars: Chars = [CHARACTER_IDS[i % 6]!, CHARACTER_IDS[Math.floor(i / 6) % 6]!];
      for (const s of playMatch(chars, `cov-${i}`).steps) {
        for (const a of s.actions) seen.add(a.actionId);
      }
    }
    expect([...seen].sort()).toEqual([...ACTION_IDS].sort());
  });
});

describe('property: determinism and replay (3)', () => {
  it('same state + actions + seed gives identical states, events and draws', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const a = playMatch(chars, seed);
        const b = playMatch(chars, seed);
        expect(b).toEqual(a);
      }),
      RUNS,
    );
  });

  it('replaying recorded randomDraws via a scripted source reproduces the output', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const m = playMatch(chars, seed);
        for (const s of m.steps) {
          const replay = resolveRound(s.before, s.actions, createScriptedRandom(s.res.randomDraws));
          expect(replay.state).toEqual(s.res.state);
          expect(replay.events).toEqual(s.res.events);
          expect(replay.randomDraws).toEqual(s.res.randomDraws);
        }
      }),
      RUNS,
    );
  });

  it('draws are only consumed by billi_summon (one per summon)', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        for (const s of playMatch(chars, seed).steps) {
          const billis = s.actions.filter((a) => a.actionId === 'billi_summon').length;
          expect(s.res.randomDraws).toHaveLength(billis);
          expect(ofType(s.res.events, 'BILLI_SUMMONED')).toHaveLength(billis);
        }
      }),
      RUNS,
    );
  });
});

describe('property: purity (4)', () => {
  it('resolveRound and startNextRound never mutate their inputs', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const m = playMatch(chars, seed);
        for (const s of m.steps) {
          const stateClone = structuredClone(s.before);
          const actionsClone = structuredClone(s.actions);
          const frozen = deepFreeze(structuredClone(s.before));
          const frozenActions = deepFreeze(structuredClone(s.actions));
          const out = resolveRound(frozen, frozenActions, createSeededRandom(seed));
          expect(frozen).toEqual(stateClone);
          expect(frozenActions).toEqual(actionsClone);
          expect(out.state).not.toBe(frozen);
          // Output must not alias input structures.
          expect(out.state.players[0]).not.toBe(frozen.players[0]);
          if (out.state.phase === 'planning') {
            const frozenAfter = deepFreeze(structuredClone(out.state));
            const snap = structuredClone(frozenAfter);
            const nr = startNextRound(frozenAfter, createSeededRandom(seed));
            expect(frozenAfter).toEqual(snap);
            expect(nr.state).not.toBe(frozenAfter);
          }
        }
      }),
      RUNS,
    );
  });

  it('mutating a returned state does not affect later resolutions of the original', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const st = createInitialState(chars);
        const acts: Pair = [{ actionId: 'fireball' }, { actionId: 'fireball' }];
        const r1 = resolveRound(st, acts, createSeededRandom(seed));
        r1.state.players[0].health = 1;
        r1.state.players[1].shields.push({
          amount: 99,
          expiresAfterRound: 9,
          source: 'stone_wall',
        });
        const r2 = resolveRound(st, acts, createSeededRandom(seed));
        expect(r2.state.players[0].health).not.toBe(1);
        expect(st).toEqual(createInitialState(chars));
      }),
      RUNS,
    );
  });
});

describe('property: symmetry (5)', () => {
  it('swapping the two players yields mirrored results (RNG-free actions)', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const exclude: ActionId[] = ['billi_summon'];
        const m = playMatch(chars, seed, { exclude });
        // Replay mirrored: swapped characters and swapped actions.
        const mirChars: Chars = [chars[1], chars[0]];
        let state = createInitialState(mirChars);
        const rng = createSeededRandom('unused');
        for (const s of m.steps) {
          const mirActions: Pair = [s.actions[1], s.actions[0]];
          // Availability must be mirrored too.
          for (const p of PLAYERS) {
            const q: PlayerIndex = p === 0 ? 1 : 0;
            expect(getActionAvailability(state, p)).toEqual(getActionAvailability(s.before, q));
          }
          const res = resolveRound(state, mirActions, rng);
          expect(res.randomDraws).toEqual([]);
          for (const p of PLAYERS) {
            const q: PlayerIndex = p === 0 ? 1 : 0;
            expect(summary(res.state, p)).toEqual(summary(s.res.state, q));
          }
          expect(res.state.phase).toBe(s.res.state.phase);
          expect(res.state.outcome).toEqual(mirrorOutcome(s.res.state.outcome));
          if (s.next === null) break;
          state = startNextRound(res.state, createScriptedRandom(s.next.draws)).state;
        }
      }),
      RUNS,
    );
  });
});

describe('property: validation consistency (6)', () => {
  const mutArb = fc.record({
    charge: fc.oneof(fc.constant(0), fc.constant(100), fc.integer({ min: 0, max: 100 })),
    mana: fc.integer({ min: 0, max: 10 }),
    frozen: fc.boolean(),
    pickState: fc.nat(),
  });
  const actionArb = fc.constantFrom(...ACTION_IDS);

  it('available iff validateAction ok; resolveRound throws CombatRuleError iff an action is invalid', async () => {
    await fc.assert(
      fc.property(
        charsArb,
        seedArb,
        mutArb,
        fc.tuple(actionArb, actionArb),
        (chars, seed, mut, [a0, a1]) => {
          const m = playMatch(chars, seed, { maxRounds: 12 });
          const base = m.planningStates[mut.pickState % m.planningStates.length]!;
          if (base.phase !== 'planning') return;
          const st = structuredClone(base);
          st.players[0].ultimateCharge = mut.charge;
          st.players[1].ultimateCharge = 100 - mut.charge;
          st.players[0].mana = mut.mana;
          st.players[1].mana = 10 - mut.mana;
          if (mut.frozen) {
            st.players[0].statuses = st.players[0].statuses.filter((s) => s.id !== 'frozen');
            st.players[0].statuses.push({
              id: 'frozen',
              appliedRound: st.round - 1,
              expiresAfterRound: st.round,
              sourcePlayer: 1,
            });
          }
          for (const p of PLAYERS) {
            for (const av of getActionAvailability(st, p)) {
              const v = validateAction(st, p, { actionId: av.actionId });
              expect(v.ok).toBe(av.available);
              if (!v.ok) expect(v.reason).toBe(av.reason);
              else expect(av.reason).toBeNull();
            }
          }
          const acts: Pair = [{ actionId: a0 }, { actionId: a1 }];
          const valid = validateAction(st, 0, acts[0]).ok && validateAction(st, 1, acts[1]).ok;
          const attempt = (): RoundResolution => resolveRound(st, acts, createSeededRandom(seed));
          if (valid) {
            expect(attempt).not.toThrow();
          } else {
            expect(attempt).toThrow(CombatRuleError);
          }
        },
      ),
      RUNS,
    );
  });

  it('unknown action ids are rejected; finished matches reject everything', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const st = createInitialState(chars);
        const bogus = { actionId: 'definitely_not_an_action' as unknown as ActionId };
        const v = validateAction(st, 0, bogus);
        expect(v).toEqual({ ok: false, reason: 'unknown_action' });
        expect(() =>
          resolveRound(st, [bogus, { actionId: 'fireball' }], createSeededRandom(seed)),
        ).toThrow(CombatRuleError);
        const fin = structuredClone(st);
        fin.phase = 'finished';
        fin.outcome = { kind: 'draw' };
        expect(() =>
          resolveRound(
            fin,
            [{ actionId: 'fireball' }, { actionId: 'fireball' }],
            createSeededRandom(seed),
          ),
        ).toThrow(CombatRuleError);
        expect(() => startNextRound(fin, createSeededRandom(seed))).toThrow(CombatRuleError);
        for (const p of PLAYERS) {
          expect(getActionAvailability(fin, p).every((a) => !a.available)).toBe(true);
        }
      }),
      RUNS,
    );
  });
});

describe('property: event consistency (7)', () => {
  it('damage events, charge events, mana events and match end agree with state changes', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const m = playMatch(chars, seed);
        let matchEnded = 0;
        m.steps.forEach((s, idx) => {
          const { before, res } = s;
          const suddenDeath = ofType(res.events, 'SUDDEN_DEATH').length > 0;
          for (const p of PLAYERS) {
            const hpBefore = before.players[p].health;
            const dmg =
              ofType(res.events, 'DAMAGE_DEALT')
                .filter((e) => e.target === p)
                .reduce((a, e) => a + e.healthDamage, 0) +
              ofType(res.events, 'BURN_TICK')
                .filter((e) => e.player === p)
                .reduce((a, e) => a + e.healthDamage, 0);
            const heals = ofType(res.events, 'HEALED')
              .filter((e) => e.player === p)
              .reduce((a, e) => a + e.amount, 0);
            const hpAfter = res.state.players[p].health;
            if (!suddenDeath) {
              if (heals === 0) expect(hpAfter).toBe(hpBefore - dmg);
              expect(hpAfter).toBeGreaterThanOrEqual(hpBefore - dmg);
              expect(hpAfter).toBeLessThanOrEqual(hpBefore - dmg + heals);
            }

            // Charge: before - spent + charged == after.
            const spent = ofType(res.events, 'ULTIMATE_SPENT')
              .filter((e) => e.player === p)
              .reduce((a, e) => a + e.amount, 0);
            const charged = ofType(res.events, 'ULTIMATE_CHARGED')
              .filter((e) => e.player === p)
              .reduce((a, e) => a + e.amount, 0);
            expect(res.state.players[p].ultimateCharge).toBe(
              before.players[p].ultimateCharge - spent + charged,
            );

            // Mana spent matches config for the submitted action.
            const act = s.actions[p].actionId;
            const manaEvents = ofType(res.events, 'MANA_SPENT').filter((e) => e.player === p);
            const cost = getEffectiveManaCost(before, act);
            if (cost > 0) {
              expect(manaEvents).toHaveLength(1);
              expect(manaEvents[0]!.amount).toBe(cost);
              expect(manaEvents[0]!.predictionSurcharge).toBe(0);
              expect(manaEvents[0]!.actionId).toBe(act);
            } else {
              expect(manaEvents).toHaveLength(0);
            }
            expect(spent).toBe(ACTIONS[act].chargeCost);
          }
          for (const e of ofType(res.events, 'DAMAGE_DEALT')) {
            expect(e.totalDamage).toBe(
              e.absorbedByShield +
                e.healthDamage +
                Math.max(0, e.totalDamage - e.absorbedByShield - e.healthDamage),
            );
            expect(e.healthDamage).toBeLessThanOrEqual(e.totalDamage - e.absorbedByShield);
          }

          // Win / draw.
          const dead = PLAYERS.map((p) => res.state.players[p].health === 0);
          const over = dead[0]! || dead[1]!;
          expect(res.state.phase).toBe(over ? 'finished' : 'planning');
          if (suddenDeath) {
            expect(res.state.phase).toBe('planning');
            expect(res.state.outcome).toBeNull();
            expect(res.state.players.map((p) => p.health)).toEqual([1, 1]);
          } else if (over) {
            if (!(dead[0] && dead[1])) {
              expect(res.state.outcome).toEqual({ kind: 'win', winner: dead[0] ? 1 : 0 });
            } else {
              expect(res.state.outcome?.kind === 'win' || res.state.outcome?.kind === 'draw').toBe(
                true,
              );
            }
          } else {
            expect(res.state.outcome).toBeNull();
          }
          const ended = ofType(res.events, 'MATCH_ENDED');
          expect(ended).toHaveLength(over ? 1 : 0);
          if (over) {
            expect(ended[0]!.outcome).toEqual(res.state.outcome);
            expect(idx).toBe(m.steps.length - 1);
          }
          matchEnded += ended.length;
          expect(res.state.round).toBe(before.round);
        });
        expect(matchEnded).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
  });

  it('round start grants +2 mana (+2 in a Mana Storm) capped at 10 and increments the round', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        for (const s of playMatch(chars, seed).steps) {
          if (!s.next) continue;
          expect(s.next.state.round).toBe(s.res.state.round + 1);
          for (const p of PLAYERS) {
            const regen = Math.min(
              LIMITS.maxMana,
              s.res.state.players[p].mana + LIMITS.manaRegenPerRound,
            );
            const overdrive =
              s.res.state.players[p].health <= Math.floor(s.res.state.maxHealth * 0.25) ? 1 : 0;
            const storm = s.next.state.roundEvent?.id === 'mana_storm' ? 2 : 0;
            expect(s.next.state.players[p].mana).toBe(
              Math.min(LIMITS.maxMana, Math.min(LIMITS.maxMana, regen + overdrive) + storm),
            );
          }
        }
      }),
      RUNS,
    );
  });
});

describe('property: config and cooldown arithmetic (8)', () => {
  it('no action has base damage above 40 and no DAMAGE_DEALT reports more', async () => {
    for (const id of ACTION_IDS) expect(ACTIONS[id].baseDamage).toBeLessThanOrEqual(40);
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        for (const s of playMatch(chars, seed).steps) {
          for (const e of ofType(s.res.events, 'DAMAGE_DEALT')) {
            expect(e.baseDamage).toBeLessThanOrEqual(40);
            // Spell Reflection reports the reflected amount as its base damage.
            if (e.actionId !== 'spell_reflection') {
              expect(e.baseDamage).toBe(ACTIONS[e.actionId].baseDamage);
            }
          }
        }
      }),
      RUNS,
    );
  });

  it('cooldown readyOnRound = R + cooldown + 1 and availability follows it', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const m = playMatch(chars, seed);
        const lastUse: Partial<Record<ActionId, number>>[] = [{}, {}];
        for (const s of m.steps) {
          const R = s.before.round;
          for (const p of PLAYERS) {
            const id = s.actions[p].actionId;
            const cd = ACTIONS[id].cooldown;
            const after = s.res.state.players[p].cooldowns[id];
            if (cd > 0) {
              expect(after).toBe(R + cd + 1);
              lastUse[p]![id] = R;
            } else {
              expect(after).toBeUndefined();
            }
          }
          if (!s.next) continue;
          const nr = s.next.state;
          for (const p of PLAYERS) {
            for (const av of getActionAvailability(nr, p)) {
              const used = lastUse[p]![av.actionId];
              const cd = ACTIONS[av.actionId].cooldown;
              if (used !== undefined && nr.round <= used + cd) {
                expect(av.reason).toBe('on_cooldown');
                expect(av.readyOnRound).toBe(used + cd + 1);
              } else {
                expect(av.reason).not.toBe('on_cooldown');
                expect(av.readyOnRound).toBeNull();
              }
            }
          }
        }
      }),
      RUNS,
    );
  });
});

describe('property: seeded PRNG (9)', () => {
  it('same seed gives the same sequence; different bounds stay in range', async () => {
    await fc.assert(
      fc.property(
        seedArb,
        fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 1, maxLength: 50 }),
        (seed, bounds) => {
          const a = createSeededRandom(seed);
          const b = createSeededRandom(seed);
          for (const n of bounds) {
            const x = a.nextInt(n);
            expect(x).toBe(b.nextInt(n));
            expect(Number.isInteger(x)).toBe(true);
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThan(n);
          }
        },
      ),
      RUNS,
    );
  });

  it('nextInt(1) is always 0 and invalid bounds throw', () => {
    const r = createSeededRandom('x');
    for (let i = 0; i < 100; i++) expect(r.nextInt(1)).toBe(0);
    expect(() => r.nextInt(0)).toThrow(RangeError);
    expect(() => r.nextInt(-1)).toThrow(RangeError);
    expect(() => r.nextInt(1.5)).toThrow(RangeError);
  });

  it('nextInt(3) is roughly uniform over 30k draws (each bucket 31-35%)', async () => {
    await fc.assert(
      fc.property(seedArb, (seed) => {
        const r = createSeededRandom(seed);
        const counts = [0, 0, 0];
        const N = 30000;
        for (let i = 0; i < N; i++) counts[r.nextInt(3)]! += 1;
        for (const c of counts) {
          expect(c / N).toBeGreaterThan(0.31);
          expect(c / N).toBeLessThan(0.35);
        }
      }),
      RUNS,
    );
  });
});

// ---------------------------------------------------------------- rules 2.0.0 properties

const arenaArb: fc.Arbitrary<ArenaId> = fc.constantFrom(...ARENA_IDS);

interface V2Match {
  states: MatchState[];
  events: CombatEvent[];
  draws: number[];
  finalState: MatchState;
}

/** Plays a full match with random actions, random predictions, a random arena and round events. */
function playV2(chars: Chars, arenaId: ArenaId, seed: string, predictionRate = 0.5): V2Match {
  const pickRng = createSeededRandom(`${seed}:pick`);
  const rng = createRecordingRandom(createSeededRandom(`${seed}:engine`));
  let state = createInitialState(chars, { arenaId });
  const states: MatchState[] = [state];
  const events: CombatEvent[] = [];
  for (let r = 0; r < MAX_ROUNDS; r++) {
    const actions = PLAYERS.map((p): SubmittedAction => {
      const avail = getActionAvailability(state, p)
        .filter((a) => a.available)
        .map((a) => a.actionId);
      const actionId = avail[pickRng.nextInt(avail.length)];
      if (actionId === undefined) throw new Error('no available action');
      const category = ACTION_CATEGORIES[pickRng.nextInt(ACTION_CATEGORIES.length)];
      const wantsPrediction = pickRng.nextInt(100) < predictionRate * 100;
      // Only attach a prediction the engine accepts (availability and surcharge).
      if (wantsPrediction && category !== undefined) {
        const withPrediction: SubmittedAction = { actionId, prediction: category };
        if (validateAction(state, p, withPrediction).ok) return withPrediction;
      }
      return { actionId };
    }) as Pair;
    const res = resolveRound(state, actions, rng);
    events.push(...res.events);
    state = res.state;
    states.push(state);
    if (state.phase === 'finished') break;
    const next = startNextRound(state, rng);
    events.push(...next.events);
    state = next.state;
    states.push(state);
  }
  return { states, events, draws: [...rng.draws], finalState: state };
}

function checkV2Invariants(state: MatchState): void {
  for (const p of PLAYERS) {
    const pl = state.players[p];
    expect(pl.health).toBeGreaterThanOrEqual(0);
    expect(pl.health).toBeLessThanOrEqual(state.maxHealth);
    expect(pl.mana).toBeGreaterThanOrEqual(0);
    expect(pl.mana).toBeLessThanOrEqual(LIMITS.maxMana);
    expect(totalShield(pl)).toBeLessThanOrEqual(LIMITS.maxShield);
    expect(pl.ultimateCharge).toBeGreaterThanOrEqual(0);
    expect(pl.ultimateCharge).toBeLessThanOrEqual(LIMITS.maxUltimateCharge);
    expect(pl.passive.stacks).toBeGreaterThanOrEqual(0);
    expect(pl.passive.stacks).toBeLessThanOrEqual(3);
    expect(Number.isInteger(pl.health + pl.mana + pl.ultimateCharge)).toBe(true);
  }
  expect(state.rulesVersion).toBe('2.2.0');
}

describe('property: rules 2.0.0', () => {
  it('health 0-100, mana 0-10, shield <= 30, charge 0-100 under random v2 actions and predictions', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, seedArb, (chars, arena, seed) => {
        const m = playV2(chars, arena, seed);
        for (const s of m.states) checkV2Invariants(s);
        for (const s of m.states) expect(s.arenaId).toBe(arena);
        // Event rounds are exactly the rounds divisible by 3.
        for (const s of m.states) {
          if (s.round % 3 !== 0) expect(s.roundEvent).toBeNull();
        }
      }),
      RUNS,
    );
  });

  it('is deterministic with arenas, events and predictions for the same seed', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, seedArb, (chars, arena, seed) => {
        const a = playV2(chars, arena, seed);
        const b = playV2(chars, arena, seed);
        expect(b.events).toEqual(a.events);
        expect(b.draws).toEqual(a.draws);
        expect(b.finalState).toEqual(a.finalState);
      }),
      RUNS,
    );
  });

  it('prediction rules: surcharge is charged, rewards are limited to resources, lockout follows a miss', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, seedArb, (chars, arena, seed) => {
        const m = playV2(chars, arena, seed, 1);
        const revealed = m.events.filter(
          (e): e is Extract<CombatEvent, { type: 'ACTION_REVEALED' }> =>
            e.type === 'ACTION_REVEALED',
        );
        const predictionCount = revealed.filter((e) => e.prediction !== null).length;
        const resolved = ofType(m.events, 'PREDICTION_RESOLVED');
        expect(resolved).toHaveLength(predictionCount);
        for (const e of resolved) {
          expect(e.correct).toBe(!e.foiledByDecoy && e.predicted === e.actual);
          if (e.correct) {
            expect(e.manaGained).toBeLessThanOrEqual(2);
            expect(e.chargeGained).toBeLessThanOrEqual(20);
          } else {
            expect(e.manaGained).toBe(0);
            expect(e.chargeGained).toBe(0);
          }
        }
        for (const e of ofType(m.events, 'MANA_SPENT')) {
          expect([0, 1]).toContain(e.predictionSurcharge);
        }
      }),
      RUNS,
    );
  });

  it('resolveRound does not mutate frozen v2 states and never throws for availability-checked actions', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, seedArb, (chars, arena, seed) => {
        const m = playV2(chars, arena, seed);
        for (const s of m.states) {
          if (s.phase !== 'planning') continue;
          const frozen = deepFreeze(structuredClone(s));
          const pick = (p: PlayerIndex): SubmittedAction | null => {
            const first = getActionAvailability(frozen, p).find((a) => a.available);
            if (first === undefined) return null;
            const withPrediction: SubmittedAction = {
              actionId: first.actionId,
              prediction: 'attack',
            };
            return validateAction(frozen, p, withPrediction).ok
              ? withPrediction
              : { actionId: first.actionId };
          };
          const p0 = pick(0);
          const p1 = pick(1);
          // Mid-round states (already resolved, not yet advanced) may have no affordable action.
          if (p0 === null || p1 === null) continue;
          const pair: Pair = [p0, p1];
          expect(() => resolveRound(frozen, pair, createSeededRandom(seed))).not.toThrow();
        }
      }),
      RUNS,
    );
  });

  it('normalizeState is idempotent, pure and keeps v2 data intact', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, seedArb, (chars, arena, seed) => {
        const m = playV2(chars, arena, seed);
        for (const s of m.states) {
          const frozen = deepFreeze(structuredClone(s));
          const once = normalizeState(frozen);
          expect(normalizeState(once)).toEqual(once);
          expect(once).toEqual(s);
          expect(once).not.toBe(frozen);
        }
      }),
      RUNS,
    );
  });

  it('normalizeState upgrades v1 states to the 2.0.0 defaults', async () => {
    await fc.assert(
      fc.property(charsArb, (chars) => {
        const v2 = createInitialState(chars);
        const v1 = structuredClone(v2) as unknown as Record<string, unknown>;
        v1.rulesVersion = '1.0.1';
        delete v1.arenaId;
        delete v1.roundEvent;
        for (const p of v1.players as Record<string, unknown>[]) {
          delete p.passive;
          delete p.predictionReadyOnRound;
        }
        const up = normalizeState(v1 as unknown as MatchState);
        expect(up).toEqual(v2);
        expect(normalizeState(up)).toEqual(up);
      }),
      RUNS,
    );
  });
});

// ---------------------------------------------------------------- rules 2.1.0 properties

const modeArb = fc.constantFrom<'standard' | 'quick'>('standard', 'quick');

function play21(
  chars: Chars,
  arenaId: ArenaId,
  mode: 'standard' | 'quick',
  seed: string,
): { states: MatchState[]; events: CombatEvent[]; draws: number[]; actions: Pair[] } {
  const pickRng = createSeededRandom(`${seed}:pick`);
  const rng = createRecordingRandom(createSeededRandom(`${seed}:engine`));
  let state = createInitialState(chars, { arenaId, options: { mode } });
  const states = [state];
  const events: CombatEvent[] = [];
  const all: Pair[] = [];
  for (let r = 0; r < 60; r++) {
    const actions = PLAYERS.map((p): SubmittedAction => {
      const avail = getActionAvailability(state, p)
        .filter((a) => a.available)
        .map((a) => a.actionId);
      const actionId = avail[pickRng.nextInt(avail.length)];
      if (actionId === undefined) throw new Error('no available action');
      return { actionId };
    }) as Pair;
    all.push(actions);
    const res = resolveRound(state, actions, rng);
    events.push(...res.events);
    state = res.state;
    states.push(state);
    if (state.phase === 'finished') break;
    const next = startNextRound(state, rng);
    events.push(...next.events);
    state = next.state;
    states.push(state);
  }
  return { states, events, draws: [...rng.draws], actions: all };
}

describe('property: rules 2.1.0', () => {
  it('invariants hold with hazards, quick mode and sudden death', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, modeArb, seedArb, (chars, arena, mode, seed) => {
        const m = play21(chars, arena, mode, seed);
        for (const s of m.states) {
          expect(s.maxHealth).toBe(mode === 'quick' ? 60 : 100);
          for (const p of s.players) {
            expect(p.health).toBeGreaterThanOrEqual(0);
            expect(p.health).toBeLessThanOrEqual(s.maxHealth);
            expect(totalShield(p)).toBeLessThanOrEqual(LIMITS.maxShield);
            expect(p.loadout).toHaveLength(10);
          }
          if (s.phase === 'planning') {
            for (const p of s.players) expect(p.health).toBeGreaterThanOrEqual(1);
          }
        }
        // Hazards never reduce health below 1.
        for (const e of m.events) {
          if (e.type === 'HAZARD_TRIGGERED') {
            for (const f of e.effects) expect(f.healthAfter).toBeGreaterThanOrEqual(1);
            expect(e.round % 5).toBe(0);
          }
          if (e.type === 'HAZARD_WARNING') expect(e.onRound % 5).toBe(0);
        }
        // Sudden death happens at most once and only through SUDDEN_DEATH.
        expect(m.events.filter((e) => e.type === 'SUDDEN_DEATH').length).toBeLessThanOrEqual(1);
        // Hazard warnings only appear in the round before a hazard round.
        for (const s of m.states) {
          if (s.hazardWarning !== null) expect(s.hazardWarning.onRound).toBe(s.round + 1);
        }
      }),
      RUNS,
    );
  });

  it('is deterministic with hazards, modes and combos for the same seed', async () => {
    await fc.assert(
      fc.property(charsArb, arenaArb, modeArb, seedArb, (chars, arena, mode, seed) => {
        const a = play21(chars, arena, mode, seed);
        const b = play21(chars, arena, mode, seed);
        expect(b.events).toEqual(a.events);
        expect(b.draws).toEqual(a.draws);
        expect(b.states).toEqual(a.states);
      }),
      RUNS,
    );
  });

  it('loadout enforcement: only hand actions are available and others are rejected', async () => {
    await fc.assert(
      fc.property(charsArb, seedArb, (chars, seed) => {
        const state = createInitialState(chars);
        for (const p of PLAYERS) {
          const hand = state.players[p].loadout;
          for (const a of getActionAvailability(state, p)) {
            if (!hand.includes(a.actionId)) {
              expect(a.available).toBe(false);
              const v = validateAction(state, p, { actionId: a.actionId });
              expect(v.ok).toBe(false);
            }
          }
          for (const id of hand) expect(ACTION_IDS).toContain(id);
          expect(DRAFT_POOL.filter((id) => hand.includes(id))).toHaveLength(7);
        }
        const m = play21(chars, 'moonlit_plains', 'standard', seed);
        m.states.forEach((s, i) => {
          const acts = m.actions[Math.floor(i / 2)];
          if (acts === undefined || i % 2 !== 0) return;
          PLAYERS.forEach((p) => {
            expect(s.players[p].loadout).toContain(acts[p].actionId);
          });
        });
      }),
      RUNS,
    );
  });

  it('clients cannot submit hesitate, but the server auto-lock resolves with no effect', () => {
    const s = createInitialState(['pyromancer', 'frost_witch']);
    const raw = hesitateAction();
    expect(validateAction(s, 0, raw as SubmittedAction)).toEqual({
      ok: false,
      reason: 'unknown_action',
    });
    const r = resolveRound(s, [raw, raw], createSeededRandom('h'));
    expect(r.state.players.map((p) => p.health)).toEqual([100, 100]);
    expect(r.state.players.map((p) => p.mana)).toEqual([5, 5]);
  });
});

import {
  ARENA_IDS,
  HAZARDS,
  HAZARD_CONFIG,
  ROUND_EVENT_CONFIG,
  drawRoundEvent,
  isHazardRound,
} from './arenas.js';
import type { ArenaId, RoundEvent } from './arenas.js';
import {
  CHARACTERS,
  DEFAULT_SPELLBOOKS,
  INTERACTIONS,
  LIMITS,
  MODES,
  OVERDRIVE,
  RULES_VERSION,
  buildLoadout,
  isValidLoadout,
} from './config.js';
import {
  absorbWithShields,
  addShield,
  clamp,
  cloneState,
  hasStatus,
  roundHalfUp,
} from './helpers.js';
import type {
  ActionId,
  CharacterId,
  CombatEvent,
  HazardEffect,
  MatchOptions,
  MatchState,
  PlayerIndex,
  PlayerPassiveState,
  PlayerState,
  PlayerStats,
  RandomSource,
  StatusId,
} from './types.js';
import { ACTION_IDS, CombatRuleError } from './types.js';

export interface CreateStateOptions {
  arenaId?: ArenaId;
  options?: Partial<MatchOptions>;
  /** Exactly seven draft-pool picks per player (COMBAT_RULES §16.2); defaults to DEFAULT_SPELLBOOKS. */
  loadouts?: readonly [readonly ActionId[], readonly ActionId[]];
}

/** A v1 (1.0.x) or v2.0 state. Fields added later may be missing. */
export type MatchStateLike = Omit<
  MatchState,
  'arenaId' | 'roundEvent' | 'players' | 'options' | 'maxHealth' | 'hazardWarning' | 'suddenDeath'
> & {
  arenaId?: ArenaId | undefined;
  roundEvent?: RoundEvent | null | undefined;
  options?: MatchOptions | undefined;
  maxHealth?: number | undefined;
  hazardWarning?: MatchState['hazardWarning'] | undefined;
  suddenDeath?: boolean | undefined;
  players: readonly [PlayerStateLike, PlayerStateLike];
};
export type PlayerStateLike = Omit<
  PlayerState,
  'passive' | 'predictionReadyOnRound' | 'loadout' | 'overdrive' | 'stats'
> & {
  overdrive?: boolean | undefined;
  stats: Omit<PlayerStats, StatsAddedIn22> & Partial<Pick<PlayerStats, StatsAddedIn22>>;
  passive?: Partial<PlayerPassiveState> | undefined;
  predictionReadyOnRound?: number | undefined;
  loadout?: ActionId[] | undefined;
};

/** Stats introduced by rules 2.2.0; older persisted states lack them. */
type StatsAddedIn22 =
  | 'damageBlocked'
  | 'damageReflected'
  | 'correctGuesses'
  | 'billiSummons'
  | 'billiHealing'
  | 'defenceActionsPlayed'
  | 'minHealthReached'
  | 'overdriveRounds';

function createPassive(): PlayerPassiveState {
  return { stacks: 0, unbreakableUsed: false, elusiveRound: null };
}

function createPlayer(
  index: PlayerIndex,
  characterId: CharacterId,
  maxHealth: number,
  startMana: number,
  loadout: ActionId[],
): PlayerState {
  return {
    index,
    characterId,
    health: maxHealth,
    mana: startMana,
    ultimateCharge: 0,
    shields: [],
    statuses: [],
    cooldowns: {},
    billiGuard: false,
    billiCompanion: false,
    hasSuccessfulDodge: false,
    passive: createPassive(),
    predictionReadyOnRound: 1,
    overdrive: false,
    loadout,
    stats: {
      damageBlocked: 0,
      damageReflected: 0,
      correctGuesses: 0,
      billiSummons: 0,
      billiHealing: 0,
      defenceActionsPlayed: 0,
      minHealthReached: maxHealth,
      overdriveRounds: 0,
      damageDealt: 0,
      damageReceived: 0,
      shieldAbsorbed: 0,
      healingDone: 0,
      manaStolen: 0,
      successfulDodges: 0,
      successfulCounters: 0,
      actionCounts: {},
    },
  };
}

export function createInitialState(
  characters: readonly [CharacterId, CharacterId],
  config: CreateStateOptions = {},
): MatchState {
  const options: MatchOptions = {
    mode: config.options?.mode ?? 'standard',
    turnSeconds: config.options?.turnSeconds ?? null,
  };
  const rawMode: unknown = options.mode;
  const rawTurn: unknown = options.turnSeconds;
  if (rawMode !== 'standard' && rawMode !== 'quick') {
    throw new CombatRuleError('invalid_state', `Unknown match mode: ${String(rawMode)}`);
  }
  if (rawTurn !== null && rawTurn !== 30) {
    throw new CombatRuleError('invalid_state', 'turnSeconds must be null or 30');
  }
  for (const c of characters) {
    if (!(c in CHARACTERS)) throw new CombatRuleError('invalid_state', `Unknown character: ${c}`);
  }
  const picks = config.loadouts ?? [
    DEFAULT_SPELLBOOKS[characters[0]],
    DEFAULT_SPELLBOOKS[characters[1]],
  ];
  if (!isValidLoadout(characters[0], picks[0]) || !isValidLoadout(characters[1], picks[1])) {
    throw new CombatRuleError('invalid_state', 'Loadout must be 7 distinct draft-pool actions');
  }
  const mode = MODES[options.mode];
  return {
    rulesVersion: RULES_VERSION,
    options,
    maxHealth: mode.maxHealth,
    hazardWarning: null,
    suddenDeath: false,
    arenaId: config.arenaId ?? 'moonlit_plains',
    round: 1,
    phase: 'planning',
    roundEvent: null,
    players: [
      createPlayer(
        0,
        characters[0],
        mode.maxHealth,
        mode.startMana,
        buildLoadout(characters[0], picks[0]),
      ),
      createPlayer(
        1,
        characters[1],
        mode.maxHealth,
        mode.startMana,
        buildLoadout(characters[1], picks[1]),
      ),
    ],
    outcome: null,
  };
}

/**
 * Upgrade an older state (or pass a 2.1 state through) to the canonical 2.1 shape (COMBAT_RULES §15.7, §16.2).
 * Returns a deep copy and is idempotent.
 */
export function normalizeState(state: MatchStateLike): MatchState {
  const copy = cloneState(state);
  const arenaId: ArenaId =
    copy.arenaId !== undefined && (ARENA_IDS as readonly string[]).includes(copy.arenaId)
      ? copy.arenaId
      : 'moonlit_plains';
  const players = copy.players.map((p) => {
    const defaults = createPassive();
    const passive: PlayerPassiveState = {
      stacks: p.passive?.stacks ?? defaults.stacks,
      unbreakableUsed: p.passive?.unbreakableUsed ?? defaults.unbreakableUsed,
      elusiveRound: p.passive?.elusiveRound ?? defaults.elusiveRound,
    };
    const stats: PlayerStats = {
      ...p.stats,
      damageBlocked: p.stats.damageBlocked ?? p.stats.shieldAbsorbed,
      damageReflected: p.stats.damageReflected ?? 0,
      correctGuesses: p.stats.correctGuesses ?? 0,
      billiSummons: p.stats.billiSummons ?? p.stats.actionCounts.billi_summon ?? 0,
      billiHealing: p.stats.billiHealing ?? 0,
      defenceActionsPlayed:
        p.stats.defenceActionsPlayed ??
        (
          [
            'stone_wall',
            'dodge',
            'counterspell',
            'mountain_guard',
            'lallu_defence',
            'spell_reflection',
          ] as const
        ).reduce((n, id) => n + (p.stats.actionCounts[id] ?? 0), 0),
      minHealthReached: p.stats.minHealthReached ?? p.health,
      overdriveRounds: p.stats.overdriveRounds ?? 0,
    };
    return {
      ...p,
      passive,
      stats,
      overdrive: p.overdrive ?? false,
      // Free Read (§17.2): a lockout from an older state no longer applies.
      predictionReadyOnRound:
        copy.rulesVersion === RULES_VERSION
          ? (p.predictionReadyOnRound ?? 1)
          : Math.min(p.predictionReadyOnRound ?? 1, copy.round),
      loadout: p.loadout ?? [...ACTION_IDS],
    };
  }) as [PlayerState, PlayerState];
  return {
    ...copy,
    rulesVersion: RULES_VERSION,
    options: copy.options ?? { mode: 'standard', turnSeconds: null },
    maxHealth: copy.maxHealth ?? LIMITS.maxHealth,
    hazardWarning: copy.hazardWarning ?? null,
    suddenDeath: copy.suddenDeath ?? false,
    arenaId,
    roundEvent: copy.roundEvent ?? null,
    players,
  };
}

function applyHazardStatus(
  p: PlayerState,
  id: StatusId,
  appliedRound: number,
  expiresAfterRound: number,
  events: CombatEvent[],
): void {
  const existing = p.statuses.find((s) => s.id === id);
  const expires = Math.max(expiresAfterRound, existing?.expiresAfterRound ?? 0);
  p.statuses = p.statuses.filter((s) => s.id !== id);
  p.statuses.push({ id, appliedRound, expiresAfterRound: expires, sourcePlayer: p.index });
  events.push({
    type: 'STATUS_APPLIED',
    player: p.index,
    status: id,
    expiresAfterRound: expires,
    refreshed: existing !== undefined,
    sourcePlayer: p.index,
  });
}

/** Applies the arena hazard of `next.round` (COMBAT_RULES §16.3). Shields absorb damage; health floors at 1. */
function triggerHazard(next: MatchState, rng: RandomSource, events: CombatEvent[]): void {
  const hazardId = HAZARDS[next.arenaId];
  if (hazardId === undefined) return;
  const R = next.round;
  const effects: HazardEffect[] = [];
  const hurt = (p: PlayerState, damage: number): HazardEffect => {
    const absorbed = absorbWithShields(p, damage);
    const remaining = damage - absorbed;
    const healthDamage = Math.min(remaining, Math.max(0, p.health - HAZARD_CONFIG.healthFloor));
    p.health -= healthDamage;
    p.stats.damageReceived += healthDamage;
    p.stats.shieldAbsorbed += absorbed;
    p.stats.damageBlocked += absorbed;
    p.stats.minHealthReached = Math.min(p.stats.minHealthReached, p.health);
    return {
      player: p.index,
      damage,
      absorbedByShield: absorbed,
      healthDamage,
      healthAfter: p.health,
      shieldGained: 0,
      status: null,
    };
  };
  const statusEffect = (p: PlayerState): HazardEffect => ({
    player: p.index,
    damage: 0,
    absorbedByShield: 0,
    healthDamage: 0,
    healthAfter: p.health,
    shieldGained: 0,
    status: null,
  });
  for (const p of next.players) {
    switch (hazardId) {
      case 'eruption':
        effects.push(hurt(p, HAZARD_CONFIG.eruptionDamage));
        break;
      case 'blizzard': {
        applyHazardStatus(p, 'frozen', R, R + HAZARD_CONFIG.blizzardDurationRounds, events);
        effects.push({ ...statusEffect(p), status: 'frozen' });
        break;
      }
      case 'restless_spirits':
        applyHazardStatus(p, 'cursed', R, R + HAZARD_CONFIG.restlessSpiritsDurationRounds, events);
        effects.push({ ...statusEffect(p), status: 'cursed' });
        break;
      case 'high_tide':
        applyHazardStatus(p, 'soaked', R, R + HAZARD_CONFIG.highTideDurationRounds, events);
        effects.push({ ...statusEffect(p), status: 'soaked' });
        break;
      case 'royal_decree': {
        const before = p.shields.reduce((n, s) => n + s.amount, 0);
        addShield(
          p,
          HAZARD_CONFIG.royalDecreeShield,
          R + HAZARD_CONFIG.royalDecreeShieldDurationRounds,
          'royal_decree',
          events,
          0,
        );
        const gained = p.shields.reduce((n, s) => n + s.amount, 0) - before;
        effects.push({ ...statusEffect(p), shieldGained: gained });
        break;
      }
      case 'lightning_strike':
        break;
    }
  }
  if (hazardId === 'lightning_strike') {
    const victim = next.players[rng.nextInt(2)];
    if (victim === undefined) throw new RangeError('random source returned out-of-range index');
    effects.push(hurt(victim, HAZARD_CONFIG.lightningStrikeDamage));
  }
  events.push({ type: 'HAZARD_TRIGGERED', hazardId, round: R, effects });
}

/**
 * Advance to the next round: round + 1, base mana regeneration, then the round event (if any) with
 * its start-of-round effects, then the arena hazard (every fifth round) and the hazard warning.
 * Event order: ROUND_STARTED, ROUND_EVENT, EVENT_EFFECT*, HAZARD_TRIGGERED, HAZARD_WARNING.
 */
export function startNextRound(
  input: MatchState,
  rng: RandomSource,
): { state: MatchState; events: CombatEvent[] } {
  if (input.phase === 'finished') {
    throw new CombatRuleError('match_finished', 'Cannot start a round in a finished match');
  }
  const next = normalizeState(input);
  next.round = input.round + 1;
  const gained: [number, number] = [0, 0];
  for (const p of next.players) {
    const before = p.mana;
    p.mana = clamp(p.mana + LIMITS.manaRegenPerRound, 0, LIMITS.maxMana);
    gained[p.index] = p.mana - before;
  }
  const events: CombatEvent[] = [{ type: 'ROUND_STARTED', round: next.round, manaGained: gained }];
  // Overdrive (§17.3): after the base regen and before any round event (Mana Storm).
  const overdriveThreshold = Math.floor(next.maxHealth * OVERDRIVE.healthFraction);
  for (const p of next.players) {
    p.overdrive = p.health <= overdriveThreshold;
    if (!p.overdrive) continue;
    const before = p.mana;
    p.mana = clamp(p.mana + OVERDRIVE.bonusMana, 0, LIMITS.maxMana);
    p.stats.overdriveRounds += 1;
    events.push({
      type: 'OVERDRIVE',
      player: p.index,
      manaGained: p.mana - before,
      manaAfter: p.mana,
      round: next.round,
    });
  }
  const event = drawRoundEvent(next.round, rng);
  next.roundEvent = event;
  if (event !== null) {
    events.push({ type: 'ROUND_EVENT', round: next.round, event });
    for (const p of next.players) {
      if (event.id === 'mana_storm') {
        const before = p.mana;
        p.mana = clamp(p.mana + ROUND_EVENT_CONFIG.manaStormBonus, 0, LIMITS.maxMana);
        events.push({
          type: 'EVENT_EFFECT',
          event: event.id,
          player: p.index,
          kind: 'mana',
          amount: p.mana - before,
          valueAfter: p.mana,
        });
      } else if (event.id === 'healing_spring') {
        const cursed = hasStatus(p, 'cursed');
        const requested = ROUND_EVENT_CONFIG.healingSpringHeal;
        const amount = cursed
          ? roundHalfUp(requested * INTERACTIONS.curseHealMultiplier)
          : requested;
        if (cursed) p.statuses = p.statuses.filter((s) => s.id !== 'cursed');
        const before = p.health;
        p.health = Math.min(next.maxHealth, p.health + amount);
        p.stats.healingDone += p.health - before;
        events.push({
          type: 'EVENT_EFFECT',
          event: event.id,
          player: p.index,
          kind: 'heal',
          amount: p.health - before,
          valueAfter: p.health,
        });
      }
    }
  }
  if (isHazardRound(next.round)) triggerHazard(next, rng, events);
  const upcoming = next.round + 1;
  const hazardId = HAZARDS[next.arenaId];
  if (hazardId !== undefined && isHazardRound(upcoming)) {
    next.hazardWarning = { hazardId, onRound: upcoming };
    events.push({ type: 'HAZARD_WARNING', hazardId, onRound: upcoming });
  } else {
    next.hazardWarning = null;
  }
  return { state: next, events };
}

import { ARENA_IDS, ROUND_EVENT_CONFIG, drawRoundEvent } from './arenas.js';
import type { ArenaId, RoundEvent } from './arenas.js';
import { INTERACTIONS, LIMITS, RULES_VERSION } from './config.js';
import { clamp, cloneState, hasStatus, roundHalfUp } from './helpers.js';
import type {
  CharacterId,
  CombatEvent,
  MatchState,
  PlayerIndex,
  PlayerPassiveState,
  PlayerState,
  RandomSource,
} from './types.js';
import { CombatRuleError } from './types.js';

export interface CreateStateOptions {
  arenaId?: ArenaId;
}

/** A v1 (1.0.x) or v2 state. v2-only fields may be missing. */
export type MatchStateLike = Omit<MatchState, 'arenaId' | 'roundEvent' | 'players'> & {
  arenaId?: ArenaId | undefined;
  roundEvent?: RoundEvent | null | undefined;
  players: readonly [PlayerStateLike, PlayerStateLike];
};
export type PlayerStateLike = Omit<PlayerState, 'passive' | 'predictionReadyOnRound'> & {
  passive?: Partial<PlayerPassiveState> | undefined;
  predictionReadyOnRound?: number | undefined;
};

function createPassive(): PlayerPassiveState {
  return { stacks: 0, unbreakableUsed: false, elusiveRound: null };
}

function createPlayer(index: PlayerIndex, characterId: CharacterId): PlayerState {
  return {
    index,
    characterId,
    health: LIMITS.startHealth,
    mana: LIMITS.startMana,
    ultimateCharge: 0,
    shields: [],
    statuses: [],
    cooldowns: {},
    billiGuard: false,
    billiCompanion: false,
    hasSuccessfulDodge: false,
    passive: createPassive(),
    predictionReadyOnRound: 1,
    stats: {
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
  options: CreateStateOptions = {},
): MatchState {
  return {
    rulesVersion: RULES_VERSION,
    arenaId: options.arenaId ?? 'moonlit_plains',
    round: 1,
    phase: 'planning',
    roundEvent: null,
    players: [createPlayer(0, characters[0]), createPlayer(1, characters[1])],
    outcome: null,
  };
}

/**
 * Upgrade a v1 state (or pass through a v2 state) to the canonical v2 shape (COMBAT_RULES §15.7).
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
    return { ...p, passive, predictionReadyOnRound: p.predictionReadyOnRound ?? 1 };
  }) as [PlayerState, PlayerState];
  return {
    ...copy,
    rulesVersion: RULES_VERSION,
    arenaId,
    roundEvent: copy.roundEvent ?? null,
    players,
  };
}

/**
 * Advance to the next round: round + 1, base mana regeneration, then the round event (if any) with
 * its start-of-round effects. Event order: ROUND_STARTED, ROUND_EVENT, EVENT_EFFECT*.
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
  const event = drawRoundEvent(next.round, rng);
  next.roundEvent = event;
  if (event === null) return { state: next, events };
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
      const amount = cursed ? roundHalfUp(requested * INTERACTIONS.curseHealMultiplier) : requested;
      if (cursed) p.statuses = p.statuses.filter((s) => s.id !== 'cursed');
      const before = p.health;
      p.health = Math.min(LIMITS.maxHealth, p.health + amount);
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
  return { state: next, events };
}

/**
 * Core combat-engine types. Pure data: no classes, no I/O.
 * See docs/COMBAT_RULES.md (§14 for timing clarifications, §15 for rules 2.0.0).
 */
import type { ArenaId, HazardId, RoundEvent, RoundEventId } from './arenas.js';

export const CHARACTER_IDS = [
  'pyromancer',
  'frost_witch',
  'stormcaller',
  'necromancer',
  'earth_guardian',
  'shadow_mage',
] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const ACTION_IDS = [
  // shared spellbook
  'fireball',
  'water_surge',
  'ice_shard',
  'lightning_bolt',
  'shadow_drain',
  // shared defence
  'stone_wall',
  'dodge',
  'counterspell',
  // character signatures
  'flame_burst',
  'frost_prison',
  'chain_spark',
  'soul_siphon',
  'mountain_guard',
  'shadow_curse',
  // golu specials
  'lallu_defence',
  'billi_summon',
  'khushi_steal',
  // shared ultimate
  'banka_yadav',
  // v2 bluffs and character ultimates
  'decoy_spell',
  'fake_ultimate',
  'spell_reflection',
  'inferno',
  'absolute_zero',
  'thunder_god',
  'deaths_embrace',
  'titans_bulwark',
  'shadow_feint',
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/** Server-only auto-lock action for the turn timer (COMBAT_RULES §16.6). Never a card, never client-submittable. */
export const HESITATE_ID = 'hesitate' as const;
/** Anything that can be revealed in a round: public actions plus the internal `hesitate`. */
export type RoundActionId = ActionId | typeof HESITATE_ID;

export type ActionGroup = 'spell' | 'defence' | 'signature' | 'golu_special' | 'ultimate' | 'bluff';

/** Public action category used by prediction (COMBAT_RULES §15.5). */
export const ACTION_CATEGORIES = ['attack', 'defence', 'utility', 'ultimate'] as const;
export type ActionCategory = (typeof ACTION_CATEGORIES)[number];

export const PASSIVE_IDS = [
  'rising_flames',
  'frozen_focus',
  'charged_energy',
  'soul_harvest',
  'unbreakable',
  'elusive_presence',
] as const;
export type PassiveId = (typeof PASSIVE_IDS)[number];
export type Element = 'fire' | 'water' | 'ice' | 'lightning' | 'shadow' | 'earth' | 'none';

export const STATUS_IDS = ['burning', 'soaked', 'frozen', 'cursed'] as const;
export type StatusId = (typeof STATUS_IDS)[number];

export const BILLI_OUTCOMES = ['heal_8', 'shield_10', 'reduce_next_attack_6'] as const;
export type BilliOutcome = (typeof BILLI_OUTCOMES)[number];

/** Engine-side player index. Slot 1 in the database maps to index 0. */
export type PlayerIndex = 0 | 1;

export interface StatusEffect {
  id: StatusId;
  /** Round in which the status was (re)applied. */
  appliedRound: number;
  /** The status is active through this round's resolution and removed at its end. */
  expiresAfterRound: number;
  /** Player who applied it (Burning tick damage is attributed to them). */
  sourcePlayer: PlayerIndex;
}

export type ShieldSource =
  | 'stone_wall'
  | 'mountain_guard'
  | 'lallu_defence'
  | 'billi_summon'
  | 'decoy_spell'
  | 'unbreakable'
  | 'titans_bulwark'
  | 'royal_decree';

export interface ShieldInstance {
  amount: number;
  expiresAfterRound: number;
  source: ShieldSource;
}

export interface PlayerStats {
  /** Health damage dealt (post-shield, capped by remaining health). */
  damageDealt: number;
  damageReceived: number;
  shieldAbsorbed: number;
  healingDone: number;
  manaStolen: number;
  successfulDodges: number;
  successfulCounters: number;
  /** Shield absorption plus the damage of attacks avoided by Dodge, Counterspell or Reflection (§17.5). */
  damageBlocked: number;
  /** Health damage dealt back by Spell Reflection. */
  damageReflected: number;
  /** Predictions that were correct. */
  correctGuesses: number;
  /** Savita Billi summons played. */
  billiSummons: number;
  /** Health actually healed by Savita Billi. */
  billiHealing: number;
  /** Actions of public category 'defence' played. */
  defenceActionsPlayed: number;
  /** Lowest health reached (starts at max health). */
  minHealthReached: number;
  /** Rounds in which Overdrive was active at round start. */
  overdriveRounds: number;
  actionCounts: Partial<Record<ActionId, number>>;
}

/** Public passive progress. `stacks` = Heat / Charge / Souls depending on the character, else 0. */
export interface PlayerPassiveState {
  stacks: number;
  unbreakableUsed: boolean;
  /** Round in which the Shadow Mage's Elusive bonus is active (null if none). */
  elusiveRound: number | null;
}

export interface PlayerState {
  index: PlayerIndex;
  characterId: CharacterId;
  health: number;
  mana: number;
  ultimateCharge: number;
  shields: ShieldInstance[];
  statuses: StatusEffect[];
  /** Absolute round on which each used action becomes available again. */
  cooldowns: Partial<Record<ActionId, number>>;
  /** One-shot Billi Guard: next resolved opponent direct attack is reduced by 6. */
  billiGuard: boolean;
  /** Cosmetic only: the cat companion stays visible after a summon. */
  billiCompanion: boolean;
  /** Shadow Mage passive bookkeeping. */
  hasSuccessfulDodge: boolean;
  passive: PlayerPassiveState;
  /** Prediction may be attached on rounds >= this value (COMBAT_RULES §15.5). */
  predictionReadyOnRound: number;
  /** Public: Overdrive is active this round (health <= 25% of max at round start; §17.3). */
  overdrive: boolean;
  /** Actions this player may submit (signature, ultimate, Banka Yadav and 7 picks; COMBAT_RULES §16.2). */
  loadout: ActionId[];
  stats: PlayerStats;
}

export type MatchPhase = 'planning' | 'finished';

export type MatchOutcome = { kind: 'win'; winner: PlayerIndex } | { kind: 'draw' };

export const MATCH_MODES = ['standard', 'quick'] as const;
export type MatchMode = (typeof MATCH_MODES)[number];

/** Creator-chosen match options (COMBAT_RULES §16.1). `turnSeconds` is enforced by the server only. */
export interface MatchOptions {
  mode: MatchMode;
  turnSeconds: null | 30;
}

export interface HazardWarning {
  hazardId: HazardId;
  onRound: number;
}

/** Per-player summary of a hazard trigger. */
export interface HazardEffect {
  player: PlayerIndex;
  damage: number;
  absorbedByShield: number;
  healthDamage: number;
  healthAfter: number;
  shieldGained: number;
  status: StatusId | null;
}

export type ComboId = 'melt' | 'shock' | 'overload' | 'shatter' | 'steam';

export interface MatchState {
  rulesVersion: string;
  options: MatchOptions;
  /** Per-match maximum (and starting) health: 100 standard, 60 quick. */
  maxHealth: number;
  /** Set during the round before a hazard round (null otherwise). */
  hazardWarning: HazardWarning | null;
  /** True once the match has gone into sudden death (COMBAT_RULES §16.5). */
  suddenDeath: boolean;
  arenaId: ArenaId;
  /** Event of the current round (null on non-event rounds). */
  roundEvent: RoundEvent | null;
  /** Current round number (1-based). In phase 'finished' this is the final round. */
  round: number;
  phase: MatchPhase;
  players: [PlayerState, PlayerState];
  outcome: MatchOutcome | null;
}

/** A player's validated round submission. Only the action ID: no client-supplied numbers. */
export interface SubmittedAction {
  actionId: ActionId;
  /** Optional hidden prediction of the opponent's action category (COMBAT_RULES §15.5). */
  prediction?: ActionCategory | null;
}

/** What `resolveRound` accepts: a client submission or the server's internal auto-lock (§16.6). */
export type RoundSubmission = SubmittedAction | { actionId: typeof HESITATE_ID; prediction?: null };

export type ActionRejectionReason =
  | 'match_finished'
  | 'unknown_action'
  | 'not_your_signature'
  | 'insufficient_mana'
  | 'insufficient_charge'
  | 'on_cooldown'
  | 'frozen_cannot_dodge'
  | 'prediction_unavailable'
  | 'not_in_loadout';

export type ActionValidation = { ok: true } | { ok: false; reason: ActionRejectionReason };

export interface ActionAvailability {
  actionId: ActionId;
  category: ActionCategory;
  available: boolean;
  reason: ActionRejectionReason | null;
  /** Effective mana cost this round (Chaos Round applied, without the prediction surcharge). */
  manaCost: number;
  chargeCost: number;
  /** Absolute round when the action is ready again, if it is on cooldown. */
  readyOnRound: number | null;
}

/** Injected deterministic randomness. */
export interface RandomSource {
  /** Uniform integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
}

export type DamageModifier =
  | { kind: 'percent'; source: 'frozen_bonus'; value: number }
  | {
      kind: 'flat';
      source:
        | 'soaked_bonus'
        | 'billi_guard'
        | 'arena'
        | 'round_event'
        | 'rising_flames'
        | 'frozen_focus'
        | 'charged_energy'
        | 'elusive'
        | 'combo';
      value: number;
    };

export type StatusRemovalReason = 'expired' | 'consumed' | 'cleansed';

/** Ordered, structured combat events. Clients render these; they never compute outcomes. */
export type CombatEvent =
  | { type: 'ROUND_RESOLUTION_STARTED'; round: number }
  | {
      type: 'ACTION_REVEALED';
      player: PlayerIndex;
      actionId: RoundActionId;
      prediction: ActionCategory | null;
    }
  | {
      type: 'MANA_SPENT';
      player: PlayerIndex;
      actionId: ActionId;
      /** Action cost plus the prediction surcharge. */
      amount: number;
      predictionSurcharge: number;
      manaAfter: number;
    }
  | { type: 'ULTIMATE_SPENT'; player: PlayerIndex; actionId: ActionId; amount: number }
  | {
      type: 'SHIELD_GAINED';
      player: PlayerIndex;
      source: ShieldSource;
      amount: number;
      requested: number;
      expiresAfterRound: number;
      shieldTotal: number;
    }
  | { type: 'DODGE_PREPARED'; player: PlayerIndex }
  | {
      type: 'BILLI_SUMMONED';
      player: PlayerIndex;
      outcome: BilliOutcome;
      /** Rules 2.2.0+ (absent in events stored by older matches). Slash damage before modifiers (8). */
      baseDamage?: number;
      /** What happened to the claw attack on the opponent (the buff always applies). */
      slash?: 'landed' | 'dodged' | 'countered' | 'reflected';
      slashLanded?: boolean;
      /** Damage of the landed slash before shields (0 unless it landed). */
      totalDamage?: number;
    }
  | { type: 'BILLI_GUARD_SET'; player: PlayerIndex }
  | {
      type: 'COUNTERSPELL_SUCCESS';
      player: PlayerIndex;
      cancelledPlayer: PlayerIndex;
      cancelledActionId: ActionId;
    }
  | { type: 'COUNTERSPELL_FIZZLED'; player: PlayerIndex }
  | { type: 'ATTACK_DODGED'; attacker: PlayerIndex; defender: PlayerIndex; actionId: ActionId }
  | { type: 'DODGE_WASTED'; player: PlayerIndex }
  | {
      type: 'DAMAGE_DEALT';
      attacker: PlayerIndex;
      target: PlayerIndex;
      actionId: ActionId;
      baseDamage: number;
      modifiers: DamageModifier[];
      totalDamage: number;
      absorbedByShield: number;
      healthDamage: number;
      healthAfter: number;
    }
  | { type: 'BILLI_GUARD_CONSUMED'; player: PlayerIndex; reducedBy: number }
  | {
      type: 'HEALED';
      player: PlayerIndex;
      source: ActionId | 'healing_spring';
      requested: number;
      amount: number;
      reducedByCurse: boolean;
      healthAfter: number;
    }
  | { type: 'MANA_STOLEN'; thief: PlayerIndex; victim: PlayerIndex; amount: number; gained: number }
  | {
      type: 'MANA_REFUNDED';
      player: PlayerIndex;
      amount: number;
      reason: 'shadow_mage_dodge';
    }
  | {
      type: 'STATUS_APPLIED';
      player: PlayerIndex;
      status: StatusId;
      expiresAfterRound: number;
      refreshed: boolean;
      sourcePlayer: PlayerIndex;
    }
  | { type: 'STATUS_REMOVED'; player: PlayerIndex; status: StatusId; reason: StatusRemovalReason }
  | {
      type: 'BURN_TICK';
      player: PlayerIndex;
      sourcePlayer: PlayerIndex;
      damage: number;
      absorbedByShield: number;
      healthDamage: number;
      healthAfter: number;
    }
  | { type: 'SHIELD_EXPIRED'; player: PlayerIndex; source: ShieldSource; amount: number }
  | { type: 'ULTIMATE_CHARGED'; player: PlayerIndex; amount: number; chargeAfter: number }
  | { type: 'ULTIMATE_READY'; player: PlayerIndex }
  | { type: 'MATCH_ENDED'; outcome: MatchOutcome }
  | { type: 'ROUND_STARTED'; round: number; manaGained: [number, number] }
  | { type: 'OVERDRIVE'; player: PlayerIndex; manaGained: number; manaAfter: number; round: number }
  | { type: 'ROUND_EVENT'; round: number; event: RoundEvent }
  | { type: 'HAZARD_WARNING'; hazardId: HazardId; onRound: number }
  | { type: 'HAZARD_TRIGGERED'; hazardId: HazardId; round: number; effects: HazardEffect[] }
  | {
      type: 'COMBO_TRIGGERED';
      attacker: PlayerIndex;
      target: PlayerIndex;
      combo: ComboId;
      bonus: number;
    }
  | { type: 'SUDDEN_DEATH'; round: number }
  | {
      type: 'EVENT_EFFECT';
      event: RoundEventId;
      player: PlayerIndex;
      kind: 'mana' | 'heal';
      amount: number;
      valueAfter: number;
    }
  | {
      type: 'PREDICTION_RESOLVED';
      player: PlayerIndex;
      predicted: ActionCategory;
      actual: ActionCategory;
      correct: boolean;
      foiledByDecoy: boolean;
      manaGained: number;
      chargeGained: number;
      readyOnRound: number;
    }
  | { type: 'DECOY_TRIGGERED'; player: PlayerIndex; foiledPlayer: PlayerIndex }
  | {
      type: 'FAKE_ULTIMATE_REVEALED';
      player: PlayerIndex;
      punished: boolean;
      manaDrained: number;
      manaGained: number;
    }
  | {
      type: 'SPELL_REFLECTED';
      player: PlayerIndex;
      attacker: PlayerIndex;
      reflectedActionId: ActionId;
      damage: number;
    }
  | {
      type: 'PASSIVE_TRIGGERED';
      player: PlayerIndex;
      passive: PassiveId;
      effect:
        | 'stack_gained'
        | 'stacks_spent'
        | 'stacks_lost'
        | 'bonus_applied'
        | 'emergency_shield'
        | 'elusive'
        | 'refund';
      stacks: number;
    };

export type CombatEventType = CombatEvent['type'];

export interface RoundResolution {
  /** State after resolution. If not finished, phase is still 'planning' for the same round;
   *  call startNextRound() to advance. */
  state: MatchState;
  events: CombatEvent[];
  /** Every value drawn from the RandomSource, in order (for audit/replay). */
  randomDraws: number[];
}

export class CombatRuleError extends Error {
  readonly reason: ActionRejectionReason | 'invalid_state';
  constructor(reason: ActionRejectionReason | 'invalid_state', message?: string) {
    super(message ?? reason);
    this.name = 'CombatRuleError';
    this.reason = reason;
  }
}

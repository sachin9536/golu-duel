/**
 * Player-safe views sent from server to clients. Never contains the opponent's pending action
 * or any server-private data (RNG seeds, password hashes, session IDs).
 */
import type {
  ActionAvailability,
  ActionCategory,
  ActionId,
  ArenaId,
  CharacterId,
  CombatEvent,
  HazardWarning,
  MatchOptions,
  PlayerPassiveState,
  RoundEvent,
  ShieldInstance,
  StatusEffect,
} from '@golu/combat-engine';
import type { DialogueLine } from './dialogue.js';
import type { CatSkin } from './content/world.js';
import type { Award, AwardStats } from './awards.js';

export type Slot = 1 | 2;

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  slot: Slot;
  avatarId: string;
}

export interface LobbyPlayer extends PublicUser {
  online: boolean;
}

export type MatchStatus = 'setup' | 'active' | 'completed' | 'abandoned';
export type EndReason = 'knockout' | 'draw' | 'forfeit' | 'cancelled';

export interface LobbyMatchSummary {
  matchId: string;
  status: 'setup' | 'active';
  createdBySlot: Slot;
  /** Arena of the open match (null for matches created before arenas existed). */
  arenaId: ArenaId | null;
  /** Slots that have joined the match. */
  joinedSlots: Slot[];
  round: number;
  /** Options chosen by the creator (shown to both players). */
  options: MatchOptions;
}

export interface LobbyState {
  /** Both provisioned players (offline ones included). */
  players: LobbyPlayer[];
  openMatch: LobbyMatchSummary | null;
  /** The most recently finished match, for the "rematch" entry point. */
  lastFinishedMatchId: string | null;
}

export interface CombatantView {
  characterId: CharacterId;
  health: number;
  mana: number;
  ultimateCharge: number;
  shield: number;
  shields: ShieldInstance[];
  statuses: StatusEffect[];
  cooldowns: Partial<Record<ActionId, number>>;
  billiGuard: boolean;
  billiCompanion: boolean;
  /** Overdrive is active this round (health <= 25% of max at round start; COMBAT_RULES §17.3). Server always sets it. */
  overdrive?: boolean;
  /** Public passive progress (Heat / Charge / Souls in `stacks`). */
  passive: PlayerPassiveState;
  /** Prediction may be attached on rounds >= this value. */
  predictionReadyOnRound: number;
}

export interface MatchPlayerView {
  slot: Slot;
  userId: string;
  displayName: string;
  avatarId: string;
  characterId: CharacterId | null;
  ready: boolean;
  online: boolean;
  /** Whether this player has locked an action for the current round (never which one). */
  locked: boolean;
  rematchRequested: boolean;
  /** Cosmetic cat companion skin from the player's profile settings. */
  catSkin: CatSkin;
  combat: CombatantView | null;
  /**
   * The seven draft picks (COMBAT_RULES §16.2; for a pre-2.1 match, the whole pool). Private to its
   * owner during setup (null for the opponent, and null for you until you saved one); public to
   * both once the match is active or over. The always-included cards are not listed here.
   */
  loadout: ActionId[] | null;
  /**
   * Additive (server always sets it). False for a placeholder entry: `players[0]` can never be
   * null in the tuple type, so when slot 1 has not joined yet it is a placeholder with
   * `joined: false`. `players[1]` is null while slot 2 has not joined.
   */
  joined?: boolean;
}

export type MatchOutcomeView =
  | { kind: 'win'; winnerSlot: Slot; reason: 'knockout' | 'forfeit' }
  | { kind: 'draw' }
  | { kind: 'cancelled' };

export interface RoundResolutionView {
  round: number;
  events: CombatEvent[];
  dialogue: DialogueLine[];
}

/** Per-player match statistics behind the awards (COMBAT_RULES §17.5). Sent once a match is completed. */
export interface PlayerMatchStats extends AwardStats {
  damageReceived: number;
  billiHealing: number;
}

export interface MatchView {
  matchId: string;
  status: MatchStatus;
  rulesVersion: string;
  stateVersion: number;
  round: number;
  phase: 'setup' | 'planning' | 'finished';
  yourSlot: Slot;
  /** The arena for this match; chosen by the server when the match is created. Display text lives in ARENA_DISPLAY. */
  arena: { id: ArenaId };
  /** Mode and turn timer chosen by the creator. */
  options: MatchOptions;
  /** Per-match maximum health: 100 standard, 60 quick. */
  maxHealth: number;
  /** Set in the round before a hazard round (null otherwise and outside planning). */
  hazardWarning: HazardWarning | null;
  /** True once the match went into sudden death. */
  suddenDeath: boolean;
  /** ISO time when the current round auto-locks (null: no timer, or not planning). */
  roundDeadline: string | null;
  /** Your own saved spellbook picks during setup (null when none saved yet). Same as players[you].loadout. */
  yourLoadout: ActionId[] | null;
  /** The event of the current round (null on non-event rounds and before the match starts). */
  roundEvent: RoundEvent | null;
  /** Indexed by slot - 1. A slot may be null while waiting for the second player to join. */
  players: [MatchPlayerView, MatchPlayerView | null];
  /** Your own locked action for the current round (private to you). */
  yourLockedAction: ActionId | null;
  /** Your own locked prediction for the current round (private to you; never the opponent's). */
  yourLockedPrediction: ActionCategory | null;
  /** Your action availability for the current round (empty outside planning). Limited to your hand: loadout plus signature, ultimate and Banka Yadav. */
  availableActions: ActionAvailability[];
  /** Whether you already sent a manual taunt this round. */
  yourTauntUsed: boolean;
  lastResolution: RoundResolutionView | null;
  outcome: MatchOutcomeView | null;
  /** 0-3 awards, only for a completed match (empty otherwise). */
  awards?: Award[];
  /** Both players' final stats indexed by slot - 1; null until the match is completed. */
  matchStats?: [PlayerMatchStats, PlayerMatchStats] | null;
  rematchOf: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface MatchSummaryPlayer {
  slot: Slot;
  userId: string;
  displayName: string;
  characterId: CharacterId | null;
  finalHealth: number | null;
  damageDealt: number;
  damageReceived: number;
  actionCounts: Partial<Record<ActionId, number>>;
  /** Award metrics; null for matches whose final state is unavailable (older or abandoned matches). */
  stats?: PlayerMatchStats | null;
}

export interface MatchSummary {
  matchId: string;
  status: MatchStatus;
  endReason: EndReason | null;
  winnerSlot: Slot | null;
  isDraw: boolean;
  rounds: number;
  durationSeconds: number | null;
  startedAt: string | null;
  completedAt: string | null;
  players: MatchSummaryPlayer[];
  /** Null for matches created before arenas existed (render as neutral). */
  arenaId: ArenaId | null;
  /** 0-3 awards (empty for older matches that have no final stats). Server always sets it. */
  awards?: Award[];
}

export interface MatchDetail extends MatchSummary {
  roundLog: RoundResolutionView[];
}

export interface PlayerLeaderboardEntry {
  userId: string;
  displayName: string;
  slot: Slot;
  wins: number;
  losses: number;
  draws: number;
  totalMatches: number;
  /** 0..100, rounded to one decimal; 0 when no decided matches. */
  winPercentage: number;
  longestWinStreak: number;
  currentWinStreak: number;
  totalDamageDealt: number;
  favouriteCharacter: CharacterId | null;
  mostUsedSpecial: ActionId | null;
}

export interface LeaderboardView {
  players: PlayerLeaderboardEntry[];
  totalCompletedMatches: number;
}

export interface CustomTaunt {
  id: string;
  text: string;
  enabled: boolean;
  createdAt: string;
}

export interface TauntBroadcast {
  matchId: string;
  round: number;
  fromSlot: Slot;
  text: string;
  /** Catalogue phrase ID, or null for a custom taunt. */
  phraseId: string | null;
  animationId: string | null;
  audioAssetId: string | null;
}

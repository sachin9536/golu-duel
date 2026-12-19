/**
 * Runtime narrowing for JSON read back from the database (jsonb columns are `unknown`).
 * Only the server writes these values; the guards check structure so a corrupt row fails
 * loudly instead of being trusted blindly.
 */
import {
  ACTION_CATEGORIES,
  ACTION_IDS,
  ARENA_IDS,
  CHARACTER_IDS,
  DRAFT_POOL,
  HESITATE_ID,
  MATCH_MODES,
  normalizeState,
  isValidLoadout,
  type ActionCategory,
  type ActionId,
  type ArenaId,
  type CharacterId,
  type CombatEvent,
  type MatchMode,
  type MatchOptions,
  type MatchState,
  type RoundSubmission,
  type SubmittedAction,
} from '@golu/combat-engine';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isActionId(v: unknown): v is ActionId {
  return typeof v === 'string' && (ACTION_IDS as readonly string[]).includes(v);
}

export function isCharacterId(v: unknown): v is CharacterId {
  return typeof v === 'string' && (CHARACTER_IDS as readonly string[]).includes(v);
}

export function isActionCategory(v: unknown): v is ActionCategory {
  return typeof v === 'string' && (ACTION_CATEGORIES as readonly string[]).includes(v);
}

export function isArenaId(v: unknown): v is ArenaId {
  return typeof v === 'string' && (ARENA_IDS as readonly string[]).includes(v);
}

/** Reads a stored commitment. The prediction is private: only the engine and the owner see it. */
export function parseSubmittedAction(v: unknown): SubmittedAction | null {
  if (!isRecord(v) || !isActionId(v.actionId)) return null;
  const prediction = isActionCategory(v.prediction) ? v.prediction : null;
  return { actionId: v.actionId, prediction };
}

/**
 * Reads a stored commitment for resolution: like parseSubmittedAction, but also understands the
 * server-written `hesitate` auto-lock (turn timer). Never used for client input.
 */
export function parseStoredAction(v: unknown): RoundSubmission | null {
  if (isRecord(v) && v.actionId === HESITATE_ID) return { actionId: HESITATE_ID, prediction: null };
  return parseSubmittedAction(v);
}

/** Reads matches.options_json; `{}` (rows from before 2.1.0) means standard mode, no timer. */
export function parseMatchOptions(v: unknown): MatchOptions {
  const rec = isRecord(v) ? v : {};
  const mode: MatchMode = (MATCH_MODES as readonly unknown[]).includes(rec.mode)
    ? (rec.mode as MatchMode)
    : 'standard';
  return { mode, turnSeconds: rec.turnSeconds === 30 ? 30 : null };
}

/** Reads match_players.loadout_json: the 7 saved picks, or null when none (or corrupt). */
export function parseLoadout(v: unknown): ActionId[] | null {
  if (!Array.isArray(v) || !v.every(isActionId)) return null;
  return isValidLoadout(v) ? [...v] : null;
}

/** The draft picks inside a state hand: every draft-pool action, in hand order. */
export function draftPicksOf(hand: readonly ActionId[]): ActionId[] {
  return hand.filter((a) => DRAFT_POOL.includes(a));
}

function isPlayerState(v: unknown, index: number): boolean {
  return (
    isRecord(v) &&
    v.index === index &&
    isCharacterId(v.characterId) &&
    typeof v.health === 'number' &&
    typeof v.mana === 'number' &&
    typeof v.ultimateCharge === 'number' &&
    Array.isArray(v.shields) &&
    Array.isArray(v.statuses) &&
    isRecord(v.cooldowns) &&
    typeof v.billiGuard === 'boolean' &&
    typeof v.billiCompanion === 'boolean' &&
    typeof v.hasSuccessfulDodge === 'boolean' &&
    isRecord(v.stats) &&
    isRecord(v.stats.actionCounts)
  );
}

export function isMatchState(v: unknown): v is MatchState {
  return (
    isRecord(v) &&
    typeof v.rulesVersion === 'string' &&
    typeof v.round === 'number' &&
    (v.phase === 'planning' || v.phase === 'finished') &&
    Array.isArray(v.players) &&
    v.players.length === 2 &&
    isPlayerState(v.players[0], 0) &&
    isPlayerState(v.players[1], 1) &&
    (v.outcome === null || isRecord(v.outcome))
  );
}

/** Validates stored JSON and upgrades 1.0.x states to the canonical 2.0.0 shape (D-051). */
export function parseMatchState(v: unknown): MatchState {
  if (!isMatchState(v)) throw new Error('Corrupt match state_json');
  return normalizeState(v);
}

export function isCombatEvent(v: unknown): v is CombatEvent {
  return isRecord(v) && typeof v.type === 'string';
}

export function parseEvents(payloads: readonly unknown[]): CombatEvent[] {
  return payloads.map((p) => {
    if (!isCombatEvent(p)) throw new Error('Corrupt match event payload');
    return p;
  });
}

export function parseActionCounts(v: unknown): Partial<Record<ActionId, number>> {
  const out: Partial<Record<ActionId, number>> = {};
  if (!isRecord(v)) return out;
  for (const [k, n] of Object.entries(v)) {
    if (isActionId(k) && typeof n === 'number') out[k] = n;
  }
  return out;
}

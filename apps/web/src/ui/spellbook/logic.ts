/** Pure spellbook-picker rules (COMBAT_RULES §16.2). No React, no network. */
import type { ActionId, CharacterId } from '@golu/combat-engine';
import { CHARACTERS, DEFAULT_SPELLBOOKS, DRAFT_PICK_COUNT, DRAFT_POOL } from '@golu/combat-engine';
import { CHARACTER_DISPLAY, DRAFT_DISPLAY_ORDER } from '@golu/shared';

export const PICK_COUNT: number = DRAFT_PICK_COUNT;

/** Cards that are always in your hand and cannot be toggled: signature, ultimate, Banka Yadav. */
export function lockedCards(character: CharacterId): ActionId[] {
  return [CHARACTERS[character].signature, CHARACTER_DISPLAY[character].ultimateId, 'banka_yadav'];
}

/** The recommended seven for a character, in draft display order. */
export function recommendedPicks(character: CharacterId): ActionId[] {
  return sortPicks(DEFAULT_SPELLBOOKS[character]);
}

/** Orders picks the way the grid shows them, so the submitted loadout is deterministic. */
export function sortPicks(picks: readonly ActionId[]): ActionId[] {
  return [...picks].sort((a, b) => DRAFT_DISPLAY_ORDER.indexOf(a) - DRAFT_DISPLAY_ORDER.indexOf(b));
}

/** Accepts a saved loadout only when it is exactly seven distinct draft-pool ids; otherwise null. */
export function sanitizeLoadout(raw: unknown): ActionId[] | null {
  if (!Array.isArray(raw) || raw.length !== PICK_COUNT) return null;
  const pool: readonly unknown[] = DRAFT_POOL;
  const ids: ActionId[] = [];
  for (const v of raw as unknown[]) {
    if (!pool.includes(v)) return null;
    ids.push(v as ActionId);
  }
  return new Set(ids).size === PICK_COUNT ? sortPicks(ids) : null;
}

/** Starting picks for a character: the saved loadout if valid, else the recommended seven. */
export function initialPicks(character: CharacterId, saved: unknown): ActionId[] {
  return sanitizeLoadout(saved) ?? recommendedPicks(character);
}

/** Toggle a card. Adding when full is refused (returns the same array); unknown ids are ignored. */
export function togglePick(picks: readonly ActionId[], id: ActionId): ActionId[] {
  if (!DRAFT_POOL.includes(id)) return [...picks];
  if (picks.includes(id)) return picks.filter((p) => p !== id);
  if (picks.length >= PICK_COUNT) return [...picks];
  return sortPicks([...picks, id]);
}

export function isComplete(picks: readonly ActionId[]): boolean {
  return picks.length === PICK_COUNT && new Set(picks).size === PICK_COUNT;
}

export function counterText(picks: readonly ActionId[]): string {
  return `${picks.length}/${PICK_COUNT}`;
}

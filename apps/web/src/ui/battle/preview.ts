/**
 * Live attack preview for the card hand. The engine's `previewAttack` needs a `MatchState`; the
 * browser only has the public `MatchView`. Everything the damage maths reads (round, arena, round
 * event, each side's character, statuses, Billi guard and passive progress) is public, so this
 * adapter rebuilds an engine state from the view and asks the engine itself. The browser never
 * re-implements a damage rule: the numbers are the engine's, and the server stays authoritative
 * (the real hit is whatever the resolution events say).
 */
import {
  createInitialState,
  previewAttack,
  type ActionId,
  type AttackPreview,
  type MatchState,
  type PlayerIndex,
} from '@golu/combat-engine';
import { COMBO_DISPLAY, type MatchView } from '@golu/shared';

/** Rebuilds the public part of the engine state. Null until both characters are chosen. */
export function previewStateFromView(view: MatchView): MatchState | null {
  const a = view.players[0];
  const b = view.players[1];
  const ca = a.combat;
  const cb = b?.combat;
  if (!ca || !cb) return null;
  const state = createInitialState([ca.characterId, cb.characterId], { arenaId: view.arena.id });
  state.round = view.round;
  state.roundEvent = view.roundEvent;
  state.suddenDeath = view.suddenDeath;
  state.maxHealth = view.maxHealth;
  [ca, cb].forEach((c, i) => {
    const p = state.players[i];
    if (!p) return;
    p.health = c.health;
    p.mana = c.mana;
    p.ultimateCharge = c.ultimateCharge;
    p.statuses = c.statuses.map((s) => ({ ...s }));
    p.billiGuard = c.billiGuard;
    p.billiCompanion = c.billiCompanion;
    p.cooldowns = { ...c.cooldowns };
    p.passive = { ...c.passive };
    p.overdrive = c.overdrive ?? false;
  });
  return state;
}

/** Preview of `actionId` for the viewer, or null for cards that do not hit the opponent. */
export function previewForViewer(
  view: MatchView,
  actionId: ActionId,
  state: MatchState | null = previewStateFromView(view),
): AttackPreview | null {
  if (!state) return null;
  const me: PlayerIndex = view.yourSlot === 1 ? 0 : 1;
  return previewAttack(state, me, actionId);
}

/** Previews for a whole hand (one state rebuild). Non-attack cards are simply absent. */
export function previewsForHand(
  view: MatchView,
  actionIds: readonly ActionId[],
): Partial<Record<ActionId, AttackPreview>> {
  const state = previewStateFromView(view);
  const out: Partial<Record<ActionId, AttackPreview>> = {};
  for (const id of actionIds) {
    const p = previewForViewer(view, id, state);
    if (p) out[id] = p;
  }
  return out;
}

export type PreviewBadgeKind = 'combo' | 'surge' | 'arena';

export interface PreviewBadge {
  kind: PreviewBadgeKind;
  /** Short text on the card, e.g. `COMBO +5!`. */
  text: string;
  /** Plain words for screen readers and the description, e.g. `Melt combo, +5 damage`. */
  label: string;
}

const signed = (n: number): string => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;

/** Badges worth glowing for: combo first, then round event surge, then arena. */
export function previewBadges(p: AttackPreview): PreviewBadge[] {
  const out: PreviewBadge[] = [];
  if (p.combos.length > 0 && p.comboBonus !== 0) {
    const names = p.combos.map((c) => COMBO_DISPLAY[c].name).join(' + ');
    out.push({
      kind: 'combo',
      text: `COMBO ${signed(p.comboBonus)}!`,
      label: `${names} combo, ${signed(p.comboBonus)} damage`,
    });
  }
  if (p.eventBonus !== 0) {
    out.push({
      kind: 'surge',
      text: `SURGE ${signed(p.eventBonus)}!`,
      label: `Elemental Surge, ${signed(p.eventBonus)} damage`,
    });
  }
  if (p.arenaBonus !== 0) {
    out.push({
      kind: 'arena',
      text: `ARENA ${signed(p.arenaBonus)}${p.arenaBonus > 0 ? '!' : ''}`,
      label: `Arena, ${signed(p.arenaBonus)} damage`,
    });
  }
  return out;
}

/** Screen-reader sentence for a card, e.g. `Deals 24 damage. Melt combo, +5 damage.` */
export function previewAria(p: AttackPreview): string {
  const parts = [`Deals ${p.damage} damage.`, ...previewBadges(p).map((b) => `${b.label}.`)];
  return parts.join(' ');
}

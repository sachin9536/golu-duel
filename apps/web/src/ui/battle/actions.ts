/**
 * Builds the grouped action list from the server's availability data. Pure display logic: the
 * server decides what is available; this only words the reasons and groups the buttons.
 */
import {
  ACTIONS,
  type ActionAvailability,
  type ActionCategory,
  type ActionGroup,
  type ActionId,
  type Element,
  LIMITS,
} from '@golu/combat-engine';
import { ACTION_DISPLAY, type MatchView } from '@golu/shared';
import { myPlayer } from '../../state/reducer';

export interface ActionEntry {
  actionId: ActionId;
  name: string;
  phrase: string | null;
  description: string;
  glyph: string;
  color: string;
  costLabel: string;
  available: boolean;
  /** Human-readable reason shown when the action cannot be selected. */
  disabledReason: string | null;
  cooldownLabel: string | null;
  group: ActionGroup;
  /** Effective mana cost this round (before any prediction surcharge). */
  manaCost: number;
  /** Public category (what an opponent's prediction guesses). */
  category: ActionCategory;
  /** Bluff actions get a BLUFF ribbon. */
  isBluff: boolean;
  /** Needs a full bar but does not spend it (Fake Ultimate). */
  keepsCharge: boolean;
  /** Display-only element, used to pick the card sigil. */
  element: Element;
  /** Cost shown on the card gem (mana, or ultimate charge when `isUltimateCost`). */
  costValue: number;
  isUltimateCost: boolean;
  /** Rounds until the card is ready again (cooldown sweep number), or null. */
  cooldownLeft: number | null;
  /** The action's full cooldown length in rounds (for the sweep fraction), or 0. */
  cooldownTotal: number;
}

export interface ActionGroupView {
  group: ActionGroup;
  title: string;
  entries: ActionEntry[];
}

/** Short tab labels for the card tray. */
export const GROUP_TABS: Record<ActionGroup, string> = {
  spell: 'Spells',
  defence: 'Defence',
  signature: 'Signature',
  golu_special: 'Golu Specials',
  bluff: 'Bluffs',
  ultimate: 'Ultimate',
};

export const GROUP_TITLES: Record<ActionGroup, string> = {
  spell: 'Spellbook',
  defence: 'Defence',
  signature: 'Signature',
  golu_special: 'Golu Specials',
  bluff: 'Bluffs',
  ultimate: 'Ultimate',
};

const GROUP_ORDER: readonly ActionGroup[] = [
  'spell',
  'defence',
  'signature',
  'golu_special',
  'bluff',
  'ultimate',
];

function plural(n: number): string {
  return n === 1 ? 'round' : 'rounds';
}

/** Charge a card needs: spending ultimates use `chargeCost`; Fake Ultimate needs it without spending. */
function chargeNeeded(a: Pick<ActionAvailability, 'actionId' | 'chargeCost'>): number {
  if (a.chargeCost > 0) return a.chargeCost;
  return ACTIONS[a.actionId].requiresCharge ? LIMITS.maxUltimateCharge : 0;
}

export function costLabel(
  a: Pick<ActionAvailability, 'actionId' | 'manaCost' | 'chargeCost'>,
): string {
  const need = chargeNeeded(a);
  if (ACTIONS[a.actionId].requiresCharge) {
    return `${a.manaCost} mana, needs ${need} charge (not spent)`;
  }
  if (need > 0) return `${need} charge`;
  return `${a.manaCost} mana`;
}

export function disabledReasonText(a: ActionAvailability, view: MatchView): string | null {
  if (a.available) return null;
  const me = myPlayer(view)?.combat;
  switch (a.reason) {
    case 'insufficient_mana':
      return `Needs ${a.manaCost} mana (you have ${me?.mana ?? 0})`;
    case 'insufficient_charge':
      return ACTIONS[a.actionId].requiresCharge
        ? `Needs ${chargeNeeded(a)} charge, does not spend it (you have ${me?.ultimateCharge ?? 0})`
        : `Needs ${chargeNeeded(a)} charge (you have ${me?.ultimateCharge ?? 0})`;
    case 'on_cooldown': {
      if (a.readyOnRound === null) return 'On cooldown';
      const left = Math.max(1, a.readyOnRound - view.round);
      return `Ready in ${left} ${plural(left)} (round ${a.readyOnRound})`;
    }
    case 'frozen_cannot_dodge':
      return 'Frozen: you cannot Dodge';
    case 'match_finished':
      return 'The match is over';
    case 'not_your_signature':
      return 'Signature of another character';
    case 'unknown_action':
      return 'Unavailable';
    case 'not_in_loadout':
      return 'Not in your spellbook';
    case 'prediction_unavailable':
      return 'Unavailable right now';
    case null:
      return 'Unavailable right now';
  }
}

export function buildActionGroups(view: MatchView): ActionGroupView[] {
  const byGroup = new Map<ActionGroup, ActionEntry[]>();
  for (const a of view.availableActions) {
    // Other characters' signatures are not yours: never show them.
    if (a.reason === 'not_your_signature') continue;
    const cfg = ACTIONS[a.actionId];
    const d = ACTION_DISPLAY[a.actionId];
    const entry: ActionEntry = {
      actionId: a.actionId,
      name: d.name,
      phrase: d.phrase,
      description: d.description,
      glyph: d.glyph,
      color: d.color,
      costLabel: costLabel(a),
      available: a.available,
      disabledReason: disabledReasonText(a, view),
      cooldownLabel:
        a.readyOnRound !== null && !a.available ? `Ready round ${a.readyOnRound}` : null,
      group: cfg.group,
      manaCost: a.manaCost,
      category: a.category,
      isBluff: cfg.group === 'bluff',
      keepsCharge: cfg.requiresCharge,
      element: cfg.element,
      costValue: chargeNeeded(a) > 0 ? chargeNeeded(a) : a.manaCost,
      isUltimateCost: chargeNeeded(a) > 0,
      cooldownLeft:
        a.reason === 'on_cooldown' && a.readyOnRound !== null
          ? Math.max(1, a.readyOnRound - view.round)
          : null,
      cooldownTotal: cfg.cooldown,
    };
    const list = byGroup.get(cfg.group) ?? [];
    list.push(entry);
    byGroup.set(cfg.group, list);
  }
  return GROUP_ORDER.flatMap((group) => {
    const entries = byGroup.get(group);
    // Banka Yadav first, so the character's own ultimate sits right next to it.
    if (group === 'ultimate')
      entries?.sort(
        (x, y) => Number(y.actionId === 'banka_yadav') - Number(x.actionId === 'banka_yadav'),
      );
    return entries && entries.length > 0 ? [{ group, title: GROUP_TITLES[group], entries }] : [];
  });
}

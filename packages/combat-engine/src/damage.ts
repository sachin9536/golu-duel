/**
 * Pure per-hit damage computation shared by the resolver and the public preview helper, so the two
 * can never drift apart (COMBAT_RULES §17.6). No events, no mutation, no randomness.
 */
import { ARENAS, ROUND_EVENT_CONFIG } from './arenas.js';
import {
  ACTIONS,
  CHARACTERS,
  COMBOS,
  COMBO_ORDER,
  INTERACTIONS,
  PASSIVES,
  type ActionConfig,
} from './config.js';
import { hasStatus, opponentOf, roundHalfUp } from './helpers.js';
import type {
  ActionId,
  ComboId,
  DamageModifier,
  MatchState,
  PlayerIndex,
  StatusId,
} from './types.js';

export interface HitComputation {
  base: number;
  modifiers: DamageModifier[];
  total: number;
  /** Statuses on the target consumed if the hit lands (Frozen by Melt, Soaked, Burning). */
  consumes: StatusId[];
  combos: { id: ComboId; bonus: number }[];
  /** Stormcaller cast a Lightning attack at full Charge. */
  fullCharge: boolean;
  consumedGuard: boolean;
}

/**
 * Damage of `cfg` fired by `attacker` at the opponent, computed from the pre-round `snapshot` of
 * statuses, passives, arena and round event. `guardActive` is the target's current Billi Guard
 * (it may have been set earlier in the same round). Shields and mitigation are not applied.
 */
export function computeHit(
  snapshot: MatchState,
  attacker: PlayerIndex,
  cfg: ActionConfig,
  guardActive: boolean,
): HitComputation {
  const R = snapshot.round;
  const arena = ARENAS[snapshot.arenaId];
  const roundEvent = snapshot.roundEvent;
  const me = snapshot.players[attacker];
  const target = snapshot.players[opponentOf(attacker)];
  const pid = CHARACTERS[me.characterId].passive;
  const stacks = me.passive.stacks;
  const modifiers: DamageModifier[] = [];
  const consumes: StatusId[] = [];
  const combos: { id: ComboId; bonus: number }[] = [];
  const fullCharge =
    pid === 'charged_energy' &&
    cfg.targetsOpponent &&
    cfg.element === 'lightning' &&
    stacks >= PASSIVES.charged_energy.maxCharge;

  for (const id of COMBO_ORDER) {
    const c = COMBOS[id];
    if (cfg.element !== c.element || !hasStatus(target, c.requires)) continue;
    if (c.onlyAction !== undefined && c.onlyAction !== cfg.id) continue;
    combos.push({ id, bonus: c.bonus });
    modifiers.push({ kind: 'flat', source: 'combo', value: c.bonus });
    if (!consumes.includes(c.requires)) consumes.push(c.requires);
  }
  // Sunken Shrine: extra damage on top of a Shock (Lightning vs Soaked).
  if (arena.soakedBonusExtra > 0 && combos.some((c) => c.id === 'shock')) {
    modifiers.push({ kind: 'flat', source: 'soaked_bonus', value: arena.soakedBonusExtra });
  }
  const arenaBonus = arena.elementDamage[cfg.element] ?? 0;
  if (arenaBonus !== 0) modifiers.push({ kind: 'flat', source: 'arena', value: arenaBonus });
  if (roundEvent?.id === 'elemental_surge' && roundEvent.element === cfg.element) {
    modifiers.push({
      kind: 'flat',
      source: 'round_event',
      value: ROUND_EVENT_CONFIG.surgeDamageBonus,
    });
  }
  if (pid === 'rising_flames' && cfg.element === 'fire' && stacks > 0) {
    modifiers.push({
      kind: 'flat',
      source: 'rising_flames',
      value: stacks * PASSIVES.rising_flames.damagePerHeat,
    });
  }
  if (pid === 'frozen_focus' && cfg.element === 'ice' && hasStatus(target, 'frozen')) {
    modifiers.push({
      kind: 'flat',
      source: 'frozen_focus',
      value: PASSIVES.frozen_focus.bonusVsFrozen,
    });
  }
  if (fullCharge) {
    modifiers.push({
      kind: 'flat',
      source: 'charged_energy',
      value: PASSIVES.charged_energy.bonusAtFullCharge,
    });
  }
  if (pid === 'elusive_presence' && me.passive.elusiveRound === R) {
    modifiers.push({
      kind: 'flat',
      source: 'elusive',
      value: PASSIVES.elusive_presence.attackBonus,
    });
  }
  if (guardActive) {
    modifiers.push({
      kind: 'flat',
      source: 'billi_guard',
      value: -INTERACTIONS.billiGuardReduction,
    });
  }
  const flat = modifiers.reduce((s, m) => (m.kind === 'flat' ? s + m.value : s), 0);
  const total = roundHalfUp(Math.max(0, cfg.baseDamage + flat));
  return {
    base: cfg.baseDamage,
    modifiers,
    total,
    consumes,
    combos,
    fullCharge,
    consumedGuard: guardActive,
  };
}

export interface AttackPreview {
  actionId: ActionId;
  baseDamage: number;
  /** Effective damage of a lone, unmitigated hit (no shield, dodge or counter): exactly what resolution deals. */
  damage: number;
  /** Highest-priority combo triggered (null if none). */
  combo: ComboId | null;
  /** All triggered combos, e.g. both Shock and Overload on a Soaked + Burning target. */
  combos: ComboId[];
  /** Human label such as "Overload" (several are joined with " + "); null if no combo. */
  comboLabel: string | null;
  comboBonus: number;
  /** Arena element modifier (may be negative). */
  arenaBonus: number;
  /** Elemental Surge bonus (0 unless the current event matches the element). */
  eventBonus: number;
  /** Passive bonuses (Rising Flames, Frozen Focus, Charged Energy, Elusive) and the Sunken Shrine Shock bonus. */
  passiveBonus: number;
  /** Negative: the target's Billi Guard reduction (0 if none). */
  guardReduction: number;
  /** Statuses on the opponent that a landed hit would consume. */
  consumes: StatusId[];
  modifiers: DamageModifier[];
}

const COMBO_LABELS: Readonly<Record<ComboId, string>> = {
  melt: 'Melt',
  shock: 'Shock',
  overload: 'Overload',
  shatter: 'Shatter',
  steam: 'Steam',
};

/**
 * Live effective damage of `actionId` for `playerIndex` against the opponent, from public state only.
 * Returns null for actions that do not target the opponent. Pure; must match `resolveRound` for a
 * lone unmitigated hit (tested). The state must be a normalized 2.2 state (`normalizeState`).
 */
export function previewAttack(
  state: MatchState,
  playerIndex: PlayerIndex,
  actionId: ActionId,
): AttackPreview | null {
  const cfg = ACTIONS[actionId];
  if (!cfg.targetsOpponent) return null;
  const target = state.players[opponentOf(playerIndex)];
  const hit = computeHit(state, playerIndex, cfg, target.billiGuard);
  const sum = (pred: (m: DamageModifier) => boolean): number =>
    hit.modifiers.reduce((s, m) => (pred(m) && m.kind === 'flat' ? s + m.value : s), 0);
  const passiveSources = new Set([
    'rising_flames',
    'frozen_focus',
    'charged_energy',
    'elusive',
    'soaked_bonus',
  ]);
  return {
    actionId,
    baseDamage: hit.base,
    damage: hit.total,
    combo: hit.combos[0]?.id ?? null,
    combos: hit.combos.map((c) => c.id),
    comboLabel:
      hit.combos.length === 0 ? null : hit.combos.map((c) => COMBO_LABELS[c.id]).join(' + '),
    comboBonus: hit.combos.reduce((s, c) => s + c.bonus, 0),
    arenaBonus: sum((m) => m.source === 'arena'),
    eventBonus: sum((m) => m.source === 'round_event'),
    passiveBonus: sum((m) => passiveSources.has(m.source)),
    guardReduction: sum((m) => m.source === 'billi_guard'),
    consumes: hit.consumes,
    modifiers: hit.modifiers,
  };
}

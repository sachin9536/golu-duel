/**
 * Pure mapping from authoritative CombatEvents to visual steps. This module (and the arena built
 * on it) only translates events into pictures and sounds; it never computes rules or numbers.
 */
import {
  ACTIONS,
  type ActionId,
  type ComboId,
  type CombatEvent,
  type HazardId,
  type PassiveId,
  type RoundEventId,
  type StatusId,
} from '@golu/combat-engine';
import type { RoundResolutionView, Slot } from '@golu/shared';
import type { SfxId } from '../audio/sfx';
import { comboVisual, hazardHits, hazardVisual, type HazardHit } from './hazardSpec';
import type { SlashOutcome } from './pawSlashSpec';
import { isHeavyHit } from './soulSpec';

export type Side = 'left' | 'right';
export type VisualElement =
  'fire' | 'water' | 'ice' | 'lightning' | 'shadow' | 'earth' | 'coins' | 'arcane';

export type VisualStep =
  | { kind: 'reveal'; left: ActionId | null; right: ActionId | null }
  | { kind: 'cast'; side: Side; actionId: ActionId; offensive: boolean }
  | {
      kind: 'projectile';
      from: Side;
      to: Side;
      element: VisualElement;
      big: boolean;
      outcome: 'hit' | 'dodged' | 'countered';
    }
  | {
      kind: 'hit';
      side: Side;
      healthDamage: number;
      absorbed: number;
      big: boolean;
      element: VisualElement;
      /** The server applied a Frozen/Soaked bonus modifier to this hit. */
      superEffective: boolean;
      /** Banka Yadav, Savita Billi's paw, reflected damage or 20+ damage: a comic heavy reaction. */
      heavy?: true;
    }
  | { kind: 'burn'; side: Side; damage: number }
  | { kind: 'shield'; side: Side; golden: boolean; earth: boolean; amount: number }
  | { kind: 'shield_end'; side: Side }
  | { kind: 'dodge'; side: Side }
  | { kind: 'counter'; side: Side; cancelledSide: Side }
  | { kind: 'heal'; side: Side; amount: number; drainFrom: Side | null }
  /** Savita Billi; `slash` is absent for events of matches played before rules 2.2.0. */
  | { kind: 'billi'; side: Side; slash?: SlashOutcome }
  | { kind: 'overdrive'; side: Side }
  | { kind: 'coins'; from: Side; to: Side; amount: number }
  | { kind: 'banka_charge'; side: Side }
  | { kind: 'status'; side: Side; status: StatusId; applied: boolean }
  | { kind: 'ko'; side: Side; draw: boolean }
  | { kind: 'victory'; side: Side }
  | { kind: 'ultimate'; side: Side; target: Side; actionId: CharacterUltimateId }
  | { kind: 'prediction'; side: Side; correct: boolean; decoyed: boolean }
  | { kind: 'decoy'; side: Side; foiled: Side }
  | { kind: 'fake_ultimate'; side: Side; punished: boolean }
  | { kind: 'reflect'; side: Side; attacker: Side; element: VisualElement }
  | { kind: 'passive'; side: Side; passive: PassiveId; effect: PassiveEffect; stacks: number }
  | {
      kind: 'event_effect';
      side: Side;
      event: RoundEventId;
      resource: 'mana' | 'heal';
      amount: number;
    }
  | { kind: 'hazard_warning'; hazardId: HazardId; onRound: number }
  | { kind: 'hazard_trigger'; hazardId: HazardId; round: number; hits: HazardHit[] }
  | { kind: 'combo'; side: Side; target: Side; combo: ComboId; bonus: number }
  | { kind: 'sudden_death'; round: number }
  | { kind: 'hesitate'; side: Side };

export const CHARACTER_ULTIMATES = [
  'inferno',
  'absolute_zero',
  'thunder_god',
  'deaths_embrace',
  'titans_bulwark',
  'shadow_feint',
] as const;
export type CharacterUltimateId = (typeof CHARACTER_ULTIMATES)[number];

export function isCharacterUltimate(id: ActionId): id is CharacterUltimateId {
  return (CHARACTER_ULTIMATES as readonly string[]).includes(id);
}

type PassiveEffect = Extract<CombatEvent, { type: 'PASSIVE_TRIGGERED' }>['effect'];

export interface PlanItem {
  step: VisualStep;
  startMs: number;
  durationMs: number;
  sfx: SfxId | null;
}

export interface ResolutionPlan {
  items: PlanItem[];
  totalMs: number;
}

/** The viewer is always drawn on the left. Slot = engine player index + 1. */
export function other(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

export function sideOf(player: 0 | 1, viewerSlot: Slot): Side {
  return player + 1 === viewerSlot ? 'left' : 'right';
}

export function elementOf(actionId: ActionId): VisualElement {
  if (actionId === 'khushi_steal') return 'coins';
  if (actionId === 'banka_yadav') return 'arcane';
  const e = ACTIONS[actionId].element;
  return e === 'none' ? 'arcane' : e;
}

const IMPACT_SFX: Readonly<Partial<Record<VisualElement, SfxId>>> = {
  fire: 'impact_fire',
  water: 'impact_water',
  ice: 'impact_ice',
  lightning: 'impact_lightning',
  shadow: 'impact_shadow',
  earth: 'impact_earth',
};

export function impactSfx(element: VisualElement): SfxId {
  return IMPACT_SFX[element] ?? 'hit';
}

/** Titan's Bulwark builds its own fortress inside the ultimate cinematic, so it is not listed. */
const EARTH_SHIELDS: ReadonlySet<string> = new Set(['stone_wall', 'mountain_guard']);

/** The two spell cards flipped at the start of a resolution (null when a side revealed nothing). */
export function revealFor(
  events: readonly CombatEvent[],
  viewerSlot: Slot,
): Extract<VisualStep, { kind: 'reveal' }> | null {
  let left: ActionId | null = null;
  let right: ActionId | null = null;
  for (const e of events) {
    if (e.type !== 'ACTION_REVEALED' || e.actionId === 'hesitate') continue;
    if (sideOf(e.player, viewerSlot) === 'left') left = e.actionId;
    else right = e.actionId;
  }
  return left || right ? { kind: 'reveal', left, right } : null;
}

export function stepsForEvents(
  events: readonly CombatEvent[],
  viewerSlot: Slot,
): Array<{ step: VisualStep; sfx: SfxId | null }> {
  const out: Array<{ step: VisualStep; sfx: SfxId | null }> = [];
  const push = (step: VisualStep, sfx: SfxId | null = null): void => {
    out.push({ step, sfx });
  };
  const s = (p: 0 | 1): Side => sideOf(p, viewerSlot);
  let reflectedElement: VisualElement = 'arcane';
  for (const e of events) {
    switch (e.type) {
      case 'ACTION_REVEALED':
        if (e.actionId === 'hesitate')
          push({ kind: 'hesitate', side: s(e.player) }, 'hesitate_fizzle');
        else if (e.actionId === 'banka_yadav')
          push({ kind: 'banka_charge', side: s(e.player) }, 'banka');
        else if (isCharacterUltimate(e.actionId))
          push(
            {
              kind: 'ultimate',
              side: s(e.player),
              target: other(s(e.player)),
              actionId: e.actionId,
            },
            `ult_${e.actionId}`,
          );
        else
          push(
            {
              kind: 'cast',
              side: s(e.player),
              actionId: e.actionId,
              offensive: ACTIONS[e.actionId].targetsOpponent,
            },
            'cast',
          );
        break;
      case 'SHIELD_GAINED':
        push(
          {
            kind: 'shield',
            side: s(e.player),
            golden: e.source === 'lallu_defence' || e.source === 'royal_decree',
            earth: EARTH_SHIELDS.has(e.source),
            amount: e.amount,
          },
          'shield',
        );
        break;
      case 'SHIELD_EXPIRED':
        push({ kind: 'shield_end', side: s(e.player) });
        break;
      case 'DODGE_PREPARED':
      case 'DODGE_WASTED':
        break;
      case 'COUNTERSPELL_SUCCESS':
        // Savita Billi's paw is the "projectile" of her own slash (see the billi step).
        if (e.cancelledActionId !== 'billi_summon')
          push({
            kind: 'projectile',
            from: s(e.cancelledPlayer),
            to: s(e.player),
            element: elementOf(e.cancelledActionId),
            big: false,
            outcome: 'countered',
          });
        push(
          { kind: 'counter', side: s(e.player), cancelledSide: s(e.cancelledPlayer) },
          'counter',
        );
        break;
      case 'ATTACK_DODGED':
        // The paw-slash plays the defender's dodge itself (the billi step).
        if (e.actionId === 'billi_summon') break;
        if (!isCharacterUltimate(e.actionId))
          push({
            kind: 'projectile',
            from: s(e.attacker),
            to: s(e.defender),
            element: elementOf(e.actionId),
            big: e.actionId === 'banka_yadav',
            outcome: 'dodged',
          });
        push({ kind: 'dodge', side: s(e.defender) }, 'dodge');
        break;
      case 'DAMAGE_DEALT': {
        const big = e.actionId === 'banka_yadav' || isCharacterUltimate(e.actionId);
        const element =
          e.actionId === 'spell_reflection' ? reflectedElement : elementOf(e.actionId);
        // Character ultimates fly their own strike inside the cinematic.
        if (!isCharacterUltimate(e.actionId) && e.actionId !== 'billi_summon')
          push({
            kind: 'projectile',
            from: s(e.attacker),
            to: s(e.target),
            element,
            big,
            outcome: 'hit',
          });
        push(
          {
            kind: 'hit',
            side: s(e.target),
            healthDamage: e.healthDamage,
            absorbed: e.absorbedByShield,
            big,
            element,
            superEffective: e.modifiers.some(
              (m) => m.source === 'frozen_bonus' || m.source === 'soaked_bonus',
            ),
            ...(isHeavyHit(e.actionId, e.healthDamage) ? { heavy: true as const } : {}),
          },
          e.healthDamage === 0 && e.absorbedByShield > 0
            ? 'shield'
            : big
              ? null
              : impactSfx(element),
        );
        break;
      }
      case 'BURN_TICK':
        push(
          { kind: 'burn', side: s(e.player), damage: e.healthDamage + e.absorbedByShield },
          'hit',
        );
        break;
      case 'HEALED':
        if (e.amount > 0)
          push(
            {
              kind: 'heal',
              side: s(e.player),
              amount: e.amount,
              drainFrom: e.source === 'shadow_drain' ? other(s(e.player)) : null,
            },
            'heal',
          );
        break;
      case 'BILLI_SUMMONED':
        push({ kind: 'billi', side: s(e.player), ...(e.slash ? { slash: e.slash } : {}) }, 'billi');
        break;
      case 'OVERDRIVE':
        push({ kind: 'overdrive', side: s(e.player) }, 'passive_proc');
        break;
      case 'MANA_STOLEN':
        push({ kind: 'coins', from: s(e.victim), to: s(e.thief), amount: e.amount }, 'coins');
        break;
      case 'STATUS_APPLIED':
        push({ kind: 'status', side: s(e.player), status: e.status, applied: true });
        break;
      case 'PREDICTION_RESOLVED':
        push(
          { kind: 'prediction', side: s(e.player), correct: e.correct, decoyed: e.foiledByDecoy },
          e.correct ? 'prediction_correct' : 'prediction_wrong',
        );
        break;
      case 'DECOY_TRIGGERED':
        push({ kind: 'decoy', side: s(e.player), foiled: s(e.foiledPlayer) }, 'decoy_puff');
        break;
      case 'FAKE_ULTIMATE_REVEALED':
        push(
          { kind: 'fake_ultimate', side: s(e.player), punished: e.punished },
          'fake_ultimate_fizzle',
        );
        break;
      case 'SPELL_REFLECTED':
        reflectedElement = elementOf(e.reflectedActionId);
        push(
          {
            kind: 'reflect',
            side: s(e.player),
            attacker: s(e.attacker),
            element: reflectedElement,
          },
          'spell_reflect',
        );
        break;
      case 'PASSIVE_TRIGGERED':
        push(
          {
            kind: 'passive',
            side: s(e.player),
            passive: e.passive,
            effect: e.effect,
            stacks: e.stacks,
          },
          'passive_proc',
        );
        break;
      case 'EVENT_EFFECT':
        if (e.amount > 0)
          push({
            kind: 'event_effect',
            side: s(e.player),
            event: e.event,
            resource: e.kind,
            amount: e.amount,
          });
        break;
      case 'COMBO_TRIGGERED':
        push(
          {
            kind: 'combo',
            side: s(e.attacker),
            target: s(e.target),
            combo: e.combo,
            bonus: e.bonus,
          },
          comboVisual(e.combo, e.bonus).sfx,
        );
        break;
      case 'HAZARD_WARNING':
        push(
          { kind: 'hazard_warning', hazardId: e.hazardId, onRound: e.onRound },
          hazardVisual(e.hazardId).warnSfx,
        );
        break;
      case 'HAZARD_TRIGGERED':
        push(
          {
            kind: 'hazard_trigger',
            hazardId: e.hazardId,
            round: e.round,
            hits: hazardHits(e.hazardId, e.effects, s),
          },
          hazardVisual(e.hazardId).triggerSfx,
        );
        break;
      case 'SUDDEN_DEATH':
        push({ kind: 'sudden_death', round: e.round }, 'sudden_death');
        break;
      case 'MATCH_ENDED':
        if (e.outcome.kind === 'win') {
          push({ kind: 'ko', side: s(e.outcome.winner === 0 ? 1 : 0), draw: false }, 'banner');
          const winner = s(e.outcome.winner);
          push({ kind: 'victory', side: winner }, winner === 'left' ? 'victory' : 'defeat');
        } else {
          push({ kind: 'ko', side: 'left', draw: true }, 'defeat');
          push({ kind: 'ko', side: 'right', draw: true });
        }
        break;
      default:
        break;
    }
  }
  return out;
}

export const STEP_DURATION_MS: Readonly<Record<VisualStep['kind'], number>> = {
  reveal: 1000,
  cast: 420,
  projectile: 460,
  hit: 480,
  burn: 360,
  shield: 520,
  shield_end: 220,
  dodge: 560,
  counter: 700,
  heal: 500,
  billi: 1100,
  overdrive: 800,
  coins: 700,
  banka_charge: 2300,
  status: 300,
  ko: 1000,
  victory: 1000,
  ultimate: 3200,
  prediction: 900,
  decoy: 800,
  fake_ultimate: 1200,
  reflect: 800,
  passive: 520,
  event_effect: 640,
  hazard_warning: 1000,
  hazard_trigger: 1500,
  combo: 650,
  sudden_death: 2400,
  hesitate: 600,
};

/** The paw-slash (rules 2.2.0) needs room to leap, claw and react; the old summon is shorter. */
export const BILLI_SLASH_STEP_MS = 1500;

export function stepDurationMs(step: VisualStep): number {
  if (step.kind === 'billi' && step.slash) return BILLI_SLASH_STEP_MS;
  return STEP_DURATION_MS[step.kind];
}

/** Steps of these kinds that sit next to each other happen at the same time. */
const PARALLEL_KINDS: ReadonlySet<VisualStep['kind']> = new Set([
  'cast',
  'shield',
  'status',
  'ko',
  'passive',
  'event_effect',
  'prediction',
  'hesitate',
  'overdrive',
]);

export const MAX_PLAN_MS = 5500;
export const MAX_BANKA_PLAN_MS = 7000;
export const MAX_ULTIMATE_PLAN_MS = MAX_BANKA_PLAN_MS;
export const MAX_REDUCED_PLAN_MS = 1500;

export function planResolution(
  resolution: Pick<RoundResolutionView, 'events'>,
  viewerSlot: Slot,
  maxMsOverride?: number,
): ResolutionPlan {
  const raw: Array<{ step: VisualStep; sfx: SfxId | null }> = [];
  const reveal = revealFor(resolution.events, viewerSlot);
  if (reveal) raw.push({ step: reveal, sfx: 'card_flip' });
  raw.push(...stepsForEvents(resolution.events, viewerSlot));
  const maxMs =
    maxMsOverride ??
    (raw.some((r) => r.step.kind === 'banka_charge' || r.step.kind === 'ultimate')
      ? MAX_ULTIMATE_PLAN_MS
      : MAX_PLAN_MS);
  const items: PlanItem[] = [];
  let clock = 0;
  let groupStart = 0;
  let groupEnd = 0;
  let prevKind: VisualStep['kind'] | null = null;
  for (const { step, sfx } of raw) {
    const dur = stepDurationMs(step);
    if (prevKind === step.kind && PARALLEL_KINDS.has(step.kind)) {
      groupEnd = Math.max(groupEnd, groupStart + dur);
      items.push({ step, startMs: groupStart, durationMs: dur, sfx });
    } else {
      groupStart = clock;
      groupEnd = clock + dur;
      items.push({ step, startMs: groupStart, durationMs: dur, sfx });
    }
    clock = groupEnd;
    prevKind = step.kind;
  }
  const scale = clock > maxMs ? maxMs / clock : 1;
  if (scale < 1) {
    for (const it of items) {
      it.startMs = Math.round(it.startMs * scale);
      it.durationMs = Math.max(60, Math.round(it.durationMs * scale));
    }
  }
  return { items, totalMs: Math.round(clock * scale) };
}

export type PassiveIcon = 'flames' | 'snow' | 'sparks' | 'wisps' | 'barrier' | 'shimmer';

/** Which small icon pop a passive trigger shows. */
export function passiveIconKind(passive: PassiveId, effect: PassiveEffect): PassiveIcon {
  if (effect === 'emergency_shield') return 'barrier';
  if (effect === 'elusive') return 'shimmer';
  switch (passive) {
    case 'rising_flames':
      return 'flames';
    case 'frozen_focus':
      return 'snow';
    case 'charged_energy':
      return 'sparks';
    case 'soul_harvest':
      return 'wisps';
    case 'unbreakable':
      return 'barrier';
    case 'elusive_presence':
      return 'shimmer';
  }
}

/** Short label floated with the icon; the stack word comes from the shared passive catalogue. */
export function passiveLabel(
  name: string,
  stackLabel: string | null,
  effect: PassiveEffect,
  stacks: number,
): string {
  switch (effect) {
    case 'stack_gained':
      return stackLabel ? `${stackLabel} ${String(stacks)}` : name;
    case 'stacks_spent':
      return stackLabel ? `${stackLabel} spent` : name;
    case 'stacks_lost':
      return stackLabel ? `${stackLabel} lost` : name;
    case 'emergency_shield':
      return 'UNBREAKABLE!';
    case 'elusive':
      return 'ELUSIVE';
    default:
      return name;
  }
}

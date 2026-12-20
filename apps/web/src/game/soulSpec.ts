/**
 * Pure spec for the wizards' "soul": idle quirks, impatience, the persistent mood overlays and
 * the one-shot comic reactions. Decisions only; src/game/soulFx.ts draws them. Cosmetic: nothing
 * here feeds back into rules.
 */
import type { CharacterId } from '@golu/combat-engine';
import type { Side, VisualStep } from './choreography';
import { mix } from './fxMath';

export type IdleQuirkId =
  'wand_twirl' | 'snowflake_puff' | 'crackle_zap' | 'skull_puff' | 'pebble_stomp' | 'smoke_blink';

export interface IdleQuirk {
  id: IdleQuirkId;
  durationMs: number;
}

export const IDLE_QUIRKS: Readonly<Record<CharacterId, IdleQuirk>> = {
  pyromancer: { id: 'wand_twirl', durationMs: 1100 },
  frost_witch: { id: 'snowflake_puff', durationMs: 1000 },
  stormcaller: { id: 'crackle_zap', durationMs: 800 },
  necromancer: { id: 'skull_puff', durationMs: 1100 },
  earth_guardian: { id: 'pebble_stomp', durationMs: 900 },
  shadow_mage: { id: 'smoke_blink', durationMs: 900 },
};

export const QUIRK_MIN_MS = 5000;
export const QUIRK_SPAN_MS = 4500;

/** Cheap deterministic hash to 0..1 so quirk timing is testable and the two wizards drift apart. */
export function hashUnit(seed: number): number {
  let h = Math.imul(Math.floor(seed) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Delay until the next idle quirk ("every few seconds"). */
export function nextQuirkDelayMs(seed: number): number {
  return Math.round(QUIRK_MIN_MS + hashUnit(seed) * QUIRK_SPAN_MS);
}

export const IMPATIENT_AFTER_MS = 15_000;
export const IMPATIENT_CYCLE_MS = 6000;
export type ImpatientCue = 'foot_tap' | 'yawn';

/** After 15 s of waiting the wizard alternates foot taps and yawns every 6 s. */
export function impatientCue(waitMs: number): { cue: ImpatientCue; cycle: number } | null {
  if (waitMs < IMPATIENT_AFTER_MS) return null;
  const cycle = Math.floor((waitMs - IMPATIENT_AFTER_MS) / IMPATIENT_CYCLE_MS);
  return { cue: cycle % 2 === 0 ? 'foot_tap' : 'yawn', cycle };
}

/** Idle quirks and impatience only play while a round is being planned and nothing animates. */
export function canFidget(phase: string, resolving: boolean, ko: boolean): boolean {
  return phase === 'planning' && !resolving && !ko;
}

/** Impatience only applies to a wizard that has not locked in yet. */
export function isWaiting(phase: string, resolving: boolean, locked: boolean): boolean {
  return phase === 'planning' && !resolving && !locked;
}

// ------------------------------------------------------------------ persistent mood

export const LOW_HEALTH_AT = 20;

export interface MoodInput {
  frozen: boolean;
  overdrive: boolean;
  health: number;
  defeated: boolean;
}

export interface Mood {
  sweat: boolean;
  shiver: boolean;
}

export function moodOf(m: MoodInput): Mood {
  if (m.defeated) return { sweat: false, shiver: false };
  const strained = m.overdrive || m.health <= LOW_HEALTH_AT;
  return { sweat: m.frozen || strained, shiver: m.frozen };
}

// ------------------------------------------------------------------ overdrive aura

export interface AuraLook {
  alpha: number;
  scaleX: number;
  scaleY: number;
  tint: number;
}

const AURA_FIRE = 0xff7a2f;
const AURA_GOLD = 0xffd24a;
const AURA_VOLT = 0x7fd8ff;

/** Fiery/electric glow: a slow pulse, with a quick electric flicker. Static in Calm. */
export function overdriveAura(timeMs: number, animate: boolean): AuraLook {
  if (!animate) return { alpha: 0.55, scaleX: 2.4, scaleY: 3.4, tint: AURA_FIRE };
  const t = timeMs / 1000;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
  const flicker = Math.sin(t * 23) * Math.sin(t * 9.7) > 0.72;
  const base = mix(AURA_FIRE, AURA_GOLD, pulse);
  return {
    alpha: 0.5 + pulse * 0.2 + (flicker ? 0.14 : 0),
    scaleX: 2.3 + pulse * 0.36,
    scaleY: 3.3 + pulse * 0.5,
    tint: flicker ? AURA_VOLT : base,
  };
}

// ------------------------------------------------------------------ comic reactions

export type SoulCue = 'smug' | 'heavy' | 'overdrive';
export interface SoulCueFor {
  side: Side;
  cue: SoulCue;
}

/** Banka Yadav, Savita's paw and reflected damage always read as heavy; so does 20+ damage. */
export const HEAVY_DAMAGE = 20;
export function isHeavyHit(actionId: string, healthDamage: number): boolean {
  if (healthDamage <= 0) return false;
  return (
    healthDamage >= HEAVY_DAMAGE ||
    actionId === 'banka_yadav' ||
    actionId === 'billi_summon' ||
    actionId === 'spell_reflection'
  );
}

export const SMUG_LINES = ['HA!', 'HEH!', 'GOTCHA!'] as const;
export function smugLine(n: number): string {
  return SMUG_LINES[((n % SMUG_LINES.length) + SMUG_LINES.length) % SMUG_LINES.length] ?? 'HA!';
}

/** Which wizard reacts, and how, to a visual step. */
export function soulCuesForStep(step: VisualStep): SoulCueFor[] {
  const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');
  switch (step.kind) {
    case 'counter':
      return [{ side: step.side, cue: 'smug' }];
    case 'dodge':
      return [{ side: step.side, cue: 'smug' }];
    case 'coins':
      return [{ side: step.to, cue: 'smug' }];
    case 'prediction':
      return step.correct && !step.decoyed ? [{ side: step.side, cue: 'smug' }] : [];
    case 'billi':
      return step.slash === 'dodged' ? [{ side: other(step.side), cue: 'smug' }] : [];
    case 'hit':
      return step.heavy && step.healthDamage > 0 ? [{ side: step.side, cue: 'heavy' }] : [];
    case 'overdrive':
      return [{ side: step.side, cue: 'overdrive' }];
    default:
      return [];
  }
}

/** Dizzy stars orbiting a head: positions at time t (ms since the hit). */
export function dizzyStar(
  i: number,
  count: number,
  tMs: number,
): { x: number; y: number; z: number } {
  const a = (tMs / 260) * Math.PI * 0.8 + (i / count) * Math.PI * 2;
  return { x: Math.cos(a) * 42, y: Math.sin(a) * 9, z: Math.sin(a) };
}

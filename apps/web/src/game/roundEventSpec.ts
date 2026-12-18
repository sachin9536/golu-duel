/**
 * Pure round-event visual data (event -> ambient spec, animation math, banner data), unit-tested
 * without Phaser. The Phaser layer that draws it is roundEventFx.ts.
 */
import type { RoundEvent, RoundEventId, SurgeElement } from '@golu/combat-engine';
import { ROUND_EVENT_DISPLAY, SURGE_ELEMENT_DISPLAY, roundEventTitle } from '@golu/shared';
import type { SfxId } from '../audio/sfx';

export type EventAmbientKind =
  'mana_swirl' | 'healing_motes' | 'eclipse' | 'surge' | 'chaos_glitch';

export const SURGE_COLORS: Readonly<Record<SurgeElement, number>> = {
  fire: 0xff7a2f,
  water: 0x3fa7ff,
  ice: 0x9be7ff,
  lightning: 0xffe14d,
  shadow: 0x8d5cff,
};

export interface EventAmbientSpec {
  kind: EventAmbientKind;
  color: number;
  accent: number;
  /** Full-screen overlay strength (0..1). */
  overlay: number;
  overlayColor: number;
}

const BASE_SPECS: Readonly<Record<RoundEventId, EventAmbientSpec>> = {
  mana_storm: {
    kind: 'mana_swirl',
    color: 0x5aa8ff,
    accent: 0xcfe6ff,
    overlay: 0.08,
    overlayColor: 0x2a4aff,
  },
  healing_spring: {
    kind: 'healing_motes',
    color: 0x6fe3a0,
    accent: 0xeaffe0,
    overlay: 0.06,
    overlayColor: 0x2aff8a,
  },
  magical_eclipse: {
    kind: 'eclipse',
    color: 0x8d5cff,
    accent: 0xffd8ff,
    overlay: 0.38,
    overlayColor: 0x07021a,
  },
  elemental_surge: {
    kind: 'surge',
    color: 0xffffff,
    accent: 0xffffff,
    overlay: 0.12,
    overlayColor: 0xffffff,
  },
  chaos_round: {
    kind: 'chaos_glitch',
    color: 0xff3fd8,
    accent: 0x3ff8ff,
    overlay: 0.07,
    overlayColor: 0xff3fd8,
  },
};

/** What the ambient layer should draw for a round event (null = nothing). */
export function eventAmbientSpec(event: RoundEvent | null): EventAmbientSpec | null {
  if (!event) return null;
  const base = BASE_SPECS[event.id];
  if (event.id === 'elemental_surge' && event.element) {
    const c = SURGE_COLORS[event.element];
    return { ...base, color: c, accent: 0xffffff, overlayColor: c };
  }
  return base;
}

/** Stable identity of an event, so the banner plays once per new event. */
export function eventKey(event: RoundEvent | null): string {
  return event ? `${event.id}:${event.element ?? ''}` : '';
}

export const EVENT_SFX: Readonly<Record<RoundEventId, SfxId>> = {
  mana_storm: 'event_mana_storm',
  healing_spring: 'event_healing_spring',
  magical_eclipse: 'event_magical_eclipse',
  elemental_surge: 'event_elemental_surge',
  chaos_round: 'event_chaos_round',
};

export interface EventBanner {
  title: string;
  description: string;
  glyph: string;
  color: string;
  sfx: SfxId;
}

export function eventBanner(event: RoundEvent): EventBanner {
  const d = ROUND_EVENT_DISPLAY[event.id];
  return {
    title: roundEventTitle(event).toUpperCase(),
    description: d.description,
    glyph: event.element ? SURGE_ELEMENT_DISPLAY[event.element].glyph : d.glyph,
    color: d.color,
    sfx: EVENT_SFX[event.id],
  };
}

/** Mana-storm swirl: two spiral arms around the arena centre. */
export function swirlPoint(i: number, n: number, t: number): { x: number; y: number } {
  const arm = i % 2;
  const k = Math.floor(i / 2) / Math.max(1, n / 2 - 1);
  const a = t * 0.9 + k * 5.2 + arm * Math.PI;
  const r = 40 + k * 250;
  return { x: 400 + Math.cos(a) * r * 1.25, y: 215 + Math.sin(a) * r * 0.5 };
}

/** Chaos glitch bar i at time t: bars hop to a new row/offset five times a second. */
export function glitchBar(i: number, t: number): { y: number; h: number; dx: number; on: boolean } {
  const step = Math.floor(t * 5) + i * 17;
  const h1 = Math.sin(step * 12.9898) * 43758.5453;
  const h2 = Math.sin(step * 78.233) * 12345.678;
  const f = (n: number): number => n - Math.floor(n);
  return {
    y: f(h1) * ARENA_HEIGHT,
    h: 6 + f(h2) * 22,
    dx: (f(h1 * 3.1) - 0.5) * 60,
    on: f(h2 * 5.7) > 0.45,
  };
}
const ARENA_HEIGHT = 450;

/** Healing/gold mote rising from the platforms; (u 0..1) picks the lane. */
export function risePoint(i: number, t: number): { x: number; y: number; a: number } {
  const lane = i % 2 === 0 ? 205 : 595;
  const k = (((t * 0.14 + i * 0.137) % 1) + 1) % 1;
  return {
    x: lane + Math.sin(t * 1.3 + i * 2.1) * 70,
    y: 360 - k * 230,
    a: Math.sin(k * Math.PI),
  };
}

/**
 * Pure visual data for rules 2.1.0 hazards, combos and sudden death (no Phaser): the omen shown
 * while a hazard is announced, the trigger effect, combo pop text and the heartbeat curve.
 * Unit-tested; hazardFx.ts draws it.
 */
import type { ComboId, HazardEffect, HazardId } from '@golu/combat-engine';
import { COMBO_DISPLAY, HAZARD_DISPLAY } from '@golu/shared';
import type { SfxId } from '../audio/sfx';
import type { Side } from './choreography';

export type OmenKind =
  | 'volcano_smoke'
  | 'blizzard_clouds'
  | 'spirits_circle'
  | 'storm_clouds'
  | 'trumpets'
  | 'tide_rising';

export type HazardTriggerKind =
  'eruption' | 'whiteout' | 'spirit_swirl' | 'lightning' | 'decree' | 'wave';

export interface HazardVisual {
  omen: OmenKind;
  trigger: HazardTriggerKind;
  color: number;
  accent: number;
  /** Tint over the whole arena while the omen is up (0..1) and its colour. */
  overlay: number;
  overlayColor: number;
  warnSfx: SfxId;
  triggerSfx: SfxId;
  /** Upper-case banner words. */
  warnTitle: string;
  triggerTitle: string;
}

const num = (hex: string): number => Number.parseInt(hex.slice(1), 16);

const BASE: Readonly<Record<HazardId, Omit<HazardVisual, 'color' | 'warnTitle' | 'triggerTitle'>>> =
  {
    eruption: {
      omen: 'volcano_smoke',
      trigger: 'eruption',
      accent: 0xffd27a,
      overlay: 0.1,
      overlayColor: 0x6a1a05,
      warnSfx: 'hazard_warning',
      triggerSfx: 'hazard_eruption',
    },
    blizzard: {
      omen: 'blizzard_clouds',
      trigger: 'whiteout',
      accent: 0xffffff,
      overlay: 0.1,
      overlayColor: 0x6fb8e8,
      warnSfx: 'hazard_warning',
      triggerSfx: 'hazard_blizzard',
    },
    restless_spirits: {
      omen: 'spirits_circle',
      trigger: 'spirit_swirl',
      accent: 0xe6d4ff,
      overlay: 0.14,
      overlayColor: 0x1a0838,
      warnSfx: 'hazard_warning',
      triggerSfx: 'hazard_spirits',
    },
    lightning_strike: {
      omen: 'storm_clouds',
      trigger: 'lightning',
      accent: 0xfff6a8,
      overlay: 0.18,
      overlayColor: 0x0a0a22,
      warnSfx: 'hazard_warning',
      triggerSfx: 'hazard_lightning',
    },
    royal_decree: {
      omen: 'trumpets',
      trigger: 'decree',
      accent: 0xfff0b0,
      overlay: 0.07,
      overlayColor: 0xffc84a,
      warnSfx: 'hazard_warning',
      triggerSfx: 'hazard_decree',
    },
    high_tide: {
      omen: 'tide_rising',
      trigger: 'wave',
      accent: 0xcfeeff,
      overlay: 0.08,
      overlayColor: 0x1a6ab8,
      warnSfx: 'hazard_warning',
      triggerSfx: 'hazard_tide',
    },
  };

export function hazardVisual(id: HazardId): HazardVisual {
  const d = HAZARD_DISPLAY[id];
  return {
    ...BASE[id],
    color: num(d.color),
    warnTitle: `${d.name.toUpperCase()} NEXT ROUND`,
    triggerTitle: `${d.name.toUpperCase()}!`,
  };
}

/** Pulse 0.55..1 for the omen strength (slow breathing). */
export function omenPulse(t: number): number {
  return 0.775 + 0.225 * Math.sin(t * 2.4);
}

export interface OmenPoint {
  x: number;
  y: number;
  alpha: number;
  scale: number;
}

const frac = (n: number): number => ((n % 1) + 1) % 1;

/** Particle i of n for an omen at time t (seconds); positions are in the 800x450 world. */
export function omenPoint(kind: OmenKind, i: number, n: number, t: number): OmenPoint {
  const u = i / Math.max(1, n);
  switch (kind) {
    case 'volcano_smoke': {
      // grey-orange plumes rising from the ground, widening as they climb
      const k = frac(t * 0.16 + u * 3.1);
      return {
        x: 110 + ((i * 131) % 580) + Math.sin(t * 0.9 + i) * 22 * k,
        y: 400 - k * 330,
        alpha: Math.sin(k * Math.PI) * 0.7,
        scale: 0.8 + k * 1.6,
      };
    }
    case 'blizzard_clouds': {
      // cloud banks drift in from the left and gather
      const k = frac(t * 0.05 + u);
      return {
        x: -80 + k * 960,
        y: 40 + (i % 4) * 34 + Math.sin(t * 0.7 + i) * 6,
        alpha: 0.55 + 0.3 * Math.sin(k * Math.PI),
        scale: 2.2 + (i % 3) * 0.5,
      };
    }
    case 'spirits_circle': {
      const a = t * 0.8 + u * Math.PI * 2;
      return {
        x: 400 + Math.cos(a) * 210,
        y: 230 + Math.sin(a) * 82 - Math.sin(t * 1.4 + i) * 10,
        alpha: 0.55 + 0.35 * Math.sin(a * 2),
        scale: 0.5 + 0.2 * Math.sin(t + i),
      };
    }
    case 'storm_clouds': {
      const k = frac(t * 0.035 + u);
      return {
        x: -60 + k * 920,
        y: 28 + (i % 3) * 30,
        alpha: 0.8,
        scale: 2.8 + (i % 2) * 0.6,
      };
    }
    case 'trumpets': {
      // golden motes fan out from the top corners toward the wizards
      const fromLeft = i % 2 === 0;
      const k = frac(t * 0.3 + u * 2);
      const sx = fromLeft ? 20 : 780;
      const tx = fromLeft ? 330 : 470;
      return {
        x: sx + (tx - sx) * k,
        y: 20 + k * 260 + Math.sin(t * 3 + i) * 8,
        alpha: Math.sin(k * Math.PI) * 0.9,
        scale: 0.35 + 0.25 * Math.sin(k * Math.PI),
      };
    }
    case 'tide_rising': {
      // a row of wave crests lifts and falls along the bottom
      const row = i % 8;
      return {
        x: 40 + (row * 720) / 7 + Math.sin(t * 1.2 + row) * 14,
        y: 428 - 24 - Math.sin(t * 0.8 + row * 0.7) * 10 - Math.floor(i / 8) * 18,
        alpha: 0.7,
        scale: 0.9 + 0.2 * Math.sin(t + row),
      };
    }
  }
}

/** Height of the rising water line (world y) at time t, easing up to 0.35 of the stage. */
export function tideLevel(t: number): number {
  const k = Math.min(1, t / 6);
  return 450 - (0.12 + 0.2 * k) * 450 - Math.sin(t * 1.3) * 3;
}

// ------------------------------------------------------------------ trigger

export interface HazardHit {
  side: Side;
  healthDamage: number;
  absorbed: number;
  shieldGained: number;
  status: HazardEffect['status'];
}

/** Rows of a hazard trigger that visibly do something; lightning keeps only the struck side. */
export function hazardHits(
  hazardId: HazardId,
  effects: readonly HazardEffect[],
  sideOfPlayer: (p: 0 | 1) => Side,
): HazardHit[] {
  const rows = effects.map((e) => ({
    side: sideOfPlayer(e.player),
    healthDamage: e.healthDamage,
    absorbed: e.absorbedByShield,
    shieldGained: e.shieldGained,
    status: e.status,
  }));
  return hazardId === 'lightning_strike' ? rows.slice(0, 1) : rows;
}

// ------------------------------------------------------------------ combos

export interface ComboVisual {
  text: string;
  color: string;
  stroke: string;
  burst: 'explosion' | 'shards' | 'steam' | 'melt' | 'shock';
  tint: number;
  sfx: SfxId;
}

const COMBO_VISUAL: Readonly<
  Record<ComboId, Pick<ComboVisual, 'stroke' | 'burst' | 'tint' | 'sfx'>>
> = {
  // Rules 2.2.0: melt (fire thaws ice: dripping meltwater) and shock (lightning on a soaked
  // target: yellow arcs) have their own bursts; the sound still shares the overload crack.
  melt: { stroke: '#5a2a00', burst: 'melt', tint: 0xff8a3d, sfx: 'combo_overload' },
  shock: { stroke: '#5a4a00', burst: 'shock', tint: 0xffe94d, sfx: 'combo_overload' },
  overload: { stroke: '#5a2a00', burst: 'explosion', tint: 0xffb02e, sfx: 'combo_overload' },
  shatter: { stroke: '#0b3a52', burst: 'shards', tint: 0x9be7ff, sfx: 'combo_shatter' },
  steam: { stroke: '#2b3440', burst: 'steam', tint: 0xdfe8f2, sfx: 'combo_steam' },
};

export function comboVisual(id: ComboId, bonus: number): ComboVisual {
  const d = COMBO_DISPLAY[id];
  return {
    ...COMBO_VISUAL[id],
    text: `${d.name.toUpperCase()}! +${String(bonus)}`,
    color: d.color,
  };
}

// ------------------------------------------------------------------ sudden death

/** Lub-dub heartbeat envelope: scale 1..1.12 with two beats per 1.1 s period. */
export function heartbeatScale(tMs: number): number {
  const c = (((tMs % 1100) + 1100) % 1100) / 1100;
  const beat = (centre: number, width: number): number => {
    const d = (c - centre) / width;
    return Math.exp(-d * d);
  };
  return 1 + 0.08 * beat(0.08, 0.06) + 0.05 * beat(0.3, 0.06);
}

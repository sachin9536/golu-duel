/**
 * Pure arena theme data: palette, props and ambient particles for each arena. The Phaser backdrop
 * only reads this table; nothing here knows about rules or numbers (the arena modifiers shown on the
 * intro card come from the shared display catalogue).
 */
import type { ArenaId } from '@golu/combat-engine';
import { ARENA_DISPLAY } from '@golu/shared';

export type AmbientKind =
  'fireflies' | 'embers' | 'snow' | 'wisps' | 'rain' | 'gold_dust' | 'bubbles';
export type PropKind =
  | 'moon'
  | 'lava'
  | 'volcano'
  | 'ice_crystals'
  | 'aurora'
  | 'dead_trees'
  | 'pillars'
  | 'banners'
  | 'kelp'
  | 'light_shafts';

export interface ArenaTheme {
  id: ArenaId;
  /** Sky gradient: top, middle, low. */
  sky: readonly [number, number, number];
  horizon: number;
  /** Far ridge, near ridge, foreground hills, dark valley. */
  ridges: readonly [number, number, number, number];
  rim: number;
  /** Fog tint (back, front). */
  fog: readonly [number, number];
  fogAlpha: number;
  platform: {
    top: number;
    topLight: number;
    side: number;
    under: number;
    underLight: number;
    glow: number;
    rune: number;
  };
  stars: boolean;
  props: readonly PropKind[];
  ambient: AmbientKind;
  ambientTint: readonly number[];
  ambientCount: number;
  /** Storm Temple only: occasional full-sky lightning flashes. */
  lightning: boolean;
  /** Cool/warm wash laid over the whole scene (colour, alpha). */
  wash: readonly [number, number];
}

export const DEFAULT_ARENA_ID: ArenaId = 'moonlit_plains';

export const ARENA_THEMES: Readonly<Record<ArenaId, ArenaTheme>> = {
  moonlit_plains: {
    id: 'moonlit_plains',
    sky: [0x0d0722, 0x2a1560, 0x5a3a9e],
    horizon: 0xff7ab8,
    ridges: [0x3a2480, 0x2b1a66, 0x1a0f40, 0x0e0626],
    rim: 0x7c5cd6,
    fog: [0x6a58b8, 0x9d8ee8],
    fogAlpha: 1,
    platform: {
      top: 0x6a4fc0,
      topLight: 0x7d62d6,
      side: 0x4a3290,
      under: 0x1d1244,
      underLight: 0x2f1d66,
      glow: 0x8d6cff,
      rune: 0xb79cff,
    },
    stars: true,
    props: ['moon'],
    ambient: 'fireflies',
    ambientTint: [0xfff08a, 0xc8ff8a],
    ambientCount: 14,
    lightning: false,
    wash: [0x000000, 0],
  },
  volcanic_crater: {
    id: 'volcanic_crater',
    sky: [0x1a0505, 0x6a1a0a, 0xd2501a],
    horizon: 0xff8a2a,
    ridges: [0x3a1008, 0x2a0b06, 0x1a0805, 0x120403],
    rim: 0xff6a2a,
    fog: [0x8a2a10, 0xff7a3a],
    fogAlpha: 0.9,
    platform: {
      top: 0x5a3a36,
      topLight: 0x7a4a3c,
      side: 0x3a2220,
      under: 0x1c0d0c,
      underLight: 0x3a1a14,
      glow: 0xff5a1f,
      rune: 0xffa24a,
    },
    stars: false,
    props: ['volcano', 'lava'],
    ambient: 'embers',
    ambientTint: [0xffb04a, 0xff6a2a, 0xffe08a],
    ambientCount: 26,
    lightning: false,
    wash: [0xff4a10, 0.08],
  },
  frozen_tundra: {
    id: 'frozen_tundra',
    sky: [0x0a1838, 0x25508a, 0x8cc6e8],
    horizon: 0xcdf2ff,
    ridges: [0x6a96c0, 0x4a7aa8, 0x2f5a88, 0x1a3a5e],
    rim: 0xe6faff,
    fog: [0x9cc8e8, 0xdff4ff],
    fogAlpha: 0.9,
    platform: {
      top: 0xa8d8ee,
      topLight: 0xd2f0fc,
      side: 0x6aa6c8,
      under: 0x2c5a82,
      underLight: 0x4a86b0,
      glow: 0x8fdcff,
      rune: 0xeaffff,
    },
    stars: true,
    props: ['aurora', 'ice_crystals'],
    ambient: 'snow',
    ambientTint: [0xffffff, 0xdff4ff],
    ambientCount: 34,
    lightning: false,
    wash: [0x6ac8ff, 0.06],
  },
  haunted_forest: {
    id: 'haunted_forest',
    sky: [0x05100d, 0x12302a, 0x2c5a48],
    horizon: 0x6aff9a,
    ridges: [0x16382e, 0x0f2a22, 0x0a1d17, 0x050f0c],
    rim: 0x5aff9a,
    fog: [0x2f6a52, 0x7affb8],
    fogAlpha: 1.5,
    platform: {
      top: 0x3a5a40,
      topLight: 0x4e7452,
      side: 0x2a3e30,
      under: 0x141f18,
      underLight: 0x22382a,
      glow: 0x5aff9a,
      rune: 0x9affc8,
    },
    stars: false,
    props: ['moon', 'dead_trees'],
    ambient: 'wisps',
    ambientTint: [0x9affc8, 0xb8ffe0, 0x7ad8ff],
    ambientCount: 16,
    lightning: false,
    wash: [0x0a3a22, 0.12],
  },
  storm_temple: {
    id: 'storm_temple',
    sky: [0x06060f, 0x1a1a38, 0x3a3a6e],
    horizon: 0x7a8aff,
    ridges: [0x24244a, 0x1a1a3a, 0x10102a, 0x08081a],
    rim: 0xb8c4ff,
    fog: [0x3a3a70, 0x7a82c8],
    fogAlpha: 1.1,
    platform: {
      top: 0x6a6a90,
      topLight: 0x8a8ab0,
      side: 0x46466a,
      under: 0x1c1c34,
      underLight: 0x34344e,
      glow: 0xffe14d,
      rune: 0xffec80,
    },
    stars: false,
    props: ['pillars'],
    ambient: 'rain',
    ambientTint: [0xb8d0ff, 0xdce8ff],
    ambientCount: 44,
    lightning: true,
    wash: [0x1a1a50, 0.1],
  },
  royal_palace: {
    id: 'royal_palace',
    sky: [0x1a0a2e, 0x4a1a52, 0xa8487a],
    horizon: 0xffd24a,
    ridges: [0x6a2a5a, 0x4a1a46, 0x341235, 0x220a22],
    rim: 0xffd24a,
    fog: [0xa8487a, 0xffd88a],
    fogAlpha: 0.7,
    platform: {
      top: 0xe8e0f0,
      topLight: 0xfaf6ff,
      side: 0xb8aed0,
      under: 0x5a3a78,
      underLight: 0x7a5a9a,
      glow: 0xffd24a,
      rune: 0xffe28a,
    },
    stars: false,
    props: ['light_shafts', 'pillars', 'banners'],
    ambient: 'gold_dust',
    ambientTint: [0xffd24a, 0xfff3b0, 0xffffff],
    ambientCount: 24,
    lightning: false,
    wash: [0xffb84a, 0.05],
  },
  sunken_shrine: {
    id: 'sunken_shrine',
    sky: [0x02121e, 0x0a3a56, 0x1c7a92],
    horizon: 0x6aeaff,
    ridges: [0x0e4660, 0x0a3550, 0x072640, 0x041828],
    rim: 0x6aeaff,
    fog: [0x1a6a8a, 0x6adcf0],
    fogAlpha: 1,
    platform: {
      top: 0x3a8a92,
      topLight: 0x56a8ac,
      side: 0x2a6068,
      under: 0x0e2e3c,
      underLight: 0x1a4a5a,
      glow: 0x3fd0ff,
      rune: 0x9aeaff,
    },
    stars: false,
    props: ['light_shafts', 'kelp'],
    ambient: 'bubbles',
    ambientTint: [0xcdf4ff, 0x9adcf0],
    ambientCount: 26,
    lightning: false,
    wash: [0x0a6a9a, 0.12],
  },
};

/** Unknown / missing arena (a pre-2.0.0 match) renders as the neutral moonlit scene. */
export function themeFor(id: ArenaId | null | undefined): ArenaTheme {
  return (id ? ARENA_THEMES[id] : undefined) ?? ARENA_THEMES[DEFAULT_ARENA_ID];
}

export interface ArenaIntroCard {
  title: string;
  subtitle: string;
  color: string;
  glyph: string;
}

/** Title card text at match start: "VOLCANIC CRATER" plus the modifier line. */
export function arenaIntroCard(id: ArenaId | null | undefined): ArenaIntroCard {
  const d = ARENA_DISPLAY[id ?? DEFAULT_ARENA_ID];
  return {
    title: d.name.toUpperCase(),
    subtitle: d.modifiers.join('  •  '),
    color: d.color,
    glyph: d.glyph,
  };
}

/** Deterministic pseudo-random sequence so scenery is identical on every device. */
export function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export interface DriftSpec {
  /** 0..1 start position inside the arena box. */
  u: number;
  v: number;
  /** Speed multiplier and phase. */
  speed: number;
  phase: number;
}

const W = 800;
const H = 450;

/**
 * Position of one ambient particle at time t (seconds). Pure so it can be tested and so no
 * per-particle tween has to be cleaned up. Returns coordinates in arena space.
 */
export function driftPosition(
  kind: AmbientKind,
  s: DriftSpec,
  t: number,
): { x: number; y: number } {
  const wrap = (n: number): number => ((n % 1) + 1) % 1;
  switch (kind) {
    case 'embers': {
      const k = wrap(s.v - t * 0.08 * s.speed);
      return {
        x: (s.u + Math.sin(t * 0.9 * s.speed + s.phase) * 0.04) * W,
        y: (0.1 + k * 0.85) * H,
      };
    }
    case 'snow': {
      const k = wrap(s.v + t * 0.07 * s.speed);
      return { x: (s.u + Math.sin(t * 0.6 * s.speed + s.phase) * 0.03 + k * 0.04) * W, y: k * H };
    }
    case 'rain': {
      const k = wrap(s.v + t * 0.9 * s.speed);
      return { x: (s.u + k * 0.08) * W, y: k * (H + 30) - 15 };
    }
    case 'bubbles': {
      const k = wrap(s.v - t * 0.1 * s.speed);
      return { x: (s.u + Math.sin(t * 1.3 * s.speed + s.phase) * 0.02) * W, y: k * H };
    }
    case 'gold_dust': {
      const k = wrap(s.v - t * 0.03 * s.speed);
      return {
        x: (s.u + Math.sin(t * 0.5 * s.speed + s.phase) * 0.05) * W,
        y: (0.05 + k * 0.9) * H + Math.cos(t * 0.7 + s.phase) * 8,
      };
    }
    case 'wisps':
    case 'fireflies': {
      const a = t * 0.3 * s.speed + s.phase;
      return {
        x: s.u * W + Math.cos(a) * 46,
        y: (0.3 + s.v * 0.5) * H + Math.sin(a * 1.3) * 24,
      };
    }
  }
}

/** Storm Temple lightning flash strength (0..1) at time t seconds: two quick strobes every ~7s. */
export function lightningAlpha(t: number): number {
  const c = ((t % 7) + 7) % 7;
  if (c > 5.9 && c < 6.0) return 0.55;
  if (c > 6.12 && c < 6.2) return 0.85;
  if (c >= 6.2 && c < 6.5) return 0.85 * (1 - (c - 6.2) / 0.3) * 0.4;
  return 0;
}

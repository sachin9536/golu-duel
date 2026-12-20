/**
 * Pure cat-companion logic: skin palettes, which reaction a visual step triggers, and the
 * idle mood. The cat is cosmetic only; it never affects or reflects rules beyond reacting to events.
 */
import type { CatSkin } from '@golu/shared';
import type { Side, VisualStep } from './choreography';

export type CatReaction = 'hiss' | 'cheer' | 'power_up' | 'celebrate' | 'sad';
export type CatMood = 'awake' | 'sleepy' | 'asleep';

/** The cat dozes off after this long without any reaction. */
export const CAT_SLEEP_AFTER_MS = 30_000;
export const CAT_DROWSY_AFTER_MS = 22_000;

export interface CatPalette {
  fur: number;
  furDark: number;
  belly: number;
  eye: number;
  innerEar: number;
  nose: number;
  tailTip: number;
  accessory: 'none' | 'crown_cape' | 'flame_tail' | 'snowflake_collar';
  accent: number;
}

export const CAT_PALETTES: Readonly<Record<CatSkin, CatPalette>> = {
  classic: {
    fur: 0xf0a040,
    furDark: 0xc87420,
    belly: 0xffe2b8,
    eye: 0x6ad04a,
    innerEar: 0xff9ab8,
    nose: 0xff6a8a,
    tailTip: 0xfff0d8,
    accessory: 'none',
    accent: 0xffb3d9,
  },
  royal: {
    fur: 0xf0a040,
    furDark: 0xc87420,
    belly: 0xffe2b8,
    eye: 0x6ad04a,
    innerEar: 0xff9ab8,
    nose: 0xff6a8a,
    tailTip: 0xfff0d8,
    accessory: 'crown_cape',
    accent: 0xffd24a,
  },
  shadow: {
    fur: 0x2a2535,
    furDark: 0x17131f,
    belly: 0x3e3550,
    eye: 0xb86aff,
    innerEar: 0x6a3a9a,
    nose: 0x8d5cff,
    tailTip: 0x4a3a6a,
    accessory: 'none',
    accent: 0x8d5cff,
  },
  fire: {
    fur: 0xe8793a,
    furDark: 0xb84a1a,
    belly: 0xffd0a0,
    eye: 0xffe14d,
    innerEar: 0xffa070,
    nose: 0xff5a3a,
    tailTip: 0xffe14d,
    accessory: 'flame_tail',
    accent: 0xff6a3d,
  },
  frost: {
    fur: 0xbfe6ff,
    furDark: 0x8cc0e8,
    belly: 0xf2fbff,
    eye: 0x3a8aff,
    innerEar: 0xd8f0ff,
    nose: 0x8fb8e8,
    tailTip: 0xffffff,
    accessory: 'snowflake_collar',
    accent: 0x8fdcff,
  },
};

export function paletteFor(skin: CatSkin): CatPalette {
  return CAT_PALETTES[skin];
}

export interface CatCue {
  side: Side;
  reaction: CatReaction;
}

const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');

/**
 * Reactions a visual step triggers. Owner is hissing when hit, cheering when it lands a hit or
 * a correct prediction; billi_summon powers the cat up; match end makes it celebrate / mourn.
 */
export function catCuesForStep(step: VisualStep): CatCue[] {
  switch (step.kind) {
    case 'hit':
      return step.healthDamage > 0
        ? [
            { side: step.side, reaction: 'hiss' },
            { side: other(step.side), reaction: 'cheer' },
          ]
        : [];
    case 'prediction':
      return step.correct ? [{ side: step.side, reaction: 'cheer' }] : [];
    case 'billi':
      // The paw-slash plays its own power-up when the cat is back home.
      return step.slash ? [] : [{ side: step.side, reaction: 'power_up' }];
    case 'victory':
      return [
        { side: step.side, reaction: 'celebrate' },
        { side: other(step.side), reaction: 'sad' },
      ];
    case 'ko':
      return step.draw ? [] : [{ side: step.side, reaction: 'sad' }];
    default:
      return [];
  }
}

export function catMood(idleMs: number): CatMood {
  if (idleMs >= CAT_SLEEP_AFTER_MS) return 'asleep';
  if (idleMs >= CAT_DROWSY_AFTER_MS) return 'sleepy';
  return 'awake';
}

/** Blink schedule: eyes closed for 140ms every ~3.4s (offset per side so the cats do not sync). */
export function isBlinking(timeMs: number, offsetMs = 0): boolean {
  const c = (timeMs + offsetMs) % 3400;
  return c > 3260;
}

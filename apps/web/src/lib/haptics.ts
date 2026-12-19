/**
 * Tiny haptics helper. Vibrates only when the browser supports it (Android Chrome; iPhone Safari
 * has no Vibration API), the `vibration` setting is on (default true; read defensively because the
 * settings type is owned elsewhere) and reduced motion is off.
 */
export type HapticKind = 'hit' | 'bigHit' | 'ko' | 'ultimate' | 'suddenDeath';

export const HAPTIC_PATTERNS: Readonly<Record<HapticKind, number | number[]>> = {
  hit: 25,
  bigHit: [40, 30, 70],
  ko: [80, 40, 80, 40, 160],
  ultimate: [30, 20, 30, 20, 120],
  suddenDeath: [120, 60, 120, 60, 240],
};

/** Damage at or above this to you counts as a "big hit". */
export const BIG_HIT_DAMAGE = 15;

/** `vibration` defaults to on; only an explicit `false` turns it off. */
export function vibrationEnabled(settings: unknown): boolean {
  if (typeof settings !== 'object' || settings === null) return true;
  return (settings as Record<string, unknown>).vibration !== false;
}

export interface HapticContext {
  settings: unknown;
  reducedMotion: boolean;
}

/** Returns true when a vibration pattern was actually sent. */
export function haptic(kind: HapticKind, ctx: HapticContext): boolean {
  if (ctx.reducedMotion || !vibrationEnabled(ctx.settings)) return false;
  try {
    const nav = globalThis.navigator as Navigator | undefined;
    if (!nav || typeof nav.vibrate !== 'function') return false;
    return nav.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    return false;
  }
}

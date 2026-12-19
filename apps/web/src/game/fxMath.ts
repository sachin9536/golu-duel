/** Pure helpers for the arena effects (no Phaser import, so they are unit-testable). */

export function hex(color: string): number {
  return Number.parseInt(color.replace('#', ''), 16);
}

export function shade(color: number, f: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * f));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round((color & 0xff) * f));
  return (r << 16) | (g << 8) | b;
}

export function mix(a: number, b: number, t: number): number {
  const ch = (shift: number): number => {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    return Math.round(x + (y - x) * t);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Camera shake strength for a hit. Scales with the server-reported damage. */
export function shakeIntensity(healthDamage: number, big: boolean): number {
  if (big) return 0.028;
  if (healthDamage <= 0) return 0;
  return Math.min(0.016, 0.003 + healthDamage * 0.0006);
}

export function shakeDurationMs(healthDamage: number, big: boolean): number {
  if (big) return 650;
  return healthDamage <= 0 ? 0 : Math.min(320, 120 + healthDamage * 8);
}

/** Hit-stop freeze (60-90 ms) for hits that hurt. */
export function hitStopMs(healthDamage: number, big: boolean): number {
  if (big) return 90;
  if (healthDamage <= 0) return 0;
  return healthDamage >= 15 ? 80 : healthDamage >= 8 ? 70 : 60;
}

/** Punch-zoom amount (added to 1) for a hit. */
export function punchZoom(healthDamage: number, big: boolean): number {
  if (big) return 0.08;
  return healthDamage >= 12 ? 0.035 : healthDamage > 0 ? 0.02 : 0;
}

/**
 * Keeps the number of live particles under a cap. Each burst/trail "reserves" its particle count
 * for its lifespan; requests beyond the cap are trimmed (and may be refused entirely).
 */
export class ParticleBudget {
  private readonly leases: Array<{ until: number; count: number }> = [];

  constructor(readonly cap = 150) {}

  live(now: number): number {
    let total = 0;
    for (let i = this.leases.length - 1; i >= 0; i -= 1) {
      const lease = this.leases[i];
      if (!lease) continue;
      if (lease.until <= now) this.leases.splice(i, 1);
      else total += lease.count;
    }
    return total;
  }

  /** Returns how many of `count` particles may be spawned right now (0..count). */
  reserve(count: number, lifespanMs: number, now: number): number {
    const free = Math.max(0, this.cap - this.live(now));
    const granted = Math.max(0, Math.min(Math.floor(count), free));
    if (granted > 0) this.leases.push({ until: now + lifespanMs, count: granted });
    return granted;
  }

  clear(): void {
    this.leases.length = 0;
  }
}

/** Plans the time budget of the reduced-motion resolution (fades only, <= 1.5 s overall). */
export class TimeBudget {
  private left: number;
  constructor(totalMs: number) {
    this.left = totalMs;
  }
  /** Spend up to `ms`; returns what could actually be spent. */
  take(ms: number): number {
    const spent = Math.max(0, Math.min(ms, this.left));
    this.left -= spent;
    return spent;
  }
}

/**
 * Horizontal band of the 800-wide world that is always visible: `stageScale` never crops the
 * world narrower than 570 units (portrait phones), centred. Keep floating text inside it.
 */
export const SAFE_X_MIN = (800 - 570) / 2 + 8;
export const SAFE_X_MAX = 800 - SAFE_X_MIN;

let bandMin = SAFE_X_MIN;
let bandMax = SAFE_X_MAX;

/** The stage framing reports which horizontal slice of the world is currently on screen. */
export function setSafeBand(min: number, max: number): void {
  if (max - min < 120) return;
  bandMin = min;
  bandMax = max;
}

export function resetSafeBand(): void {
  bandMin = SAFE_X_MIN;
  bandMax = SAFE_X_MAX;
}

export function getSafeBand(): { min: number; max: number } {
  return { min: bandMin, max: bandMax };
}

/** Clamp a centred label of `halfWidth` so it stays fully inside the always-visible band. */
export function clampToSafeX(x: number, halfWidth: number): number {
  const lo = bandMin + halfWidth;
  const hi = bandMax - halfWidth;
  if (lo > hi) return 400;
  return Math.min(hi, Math.max(lo, x));
}

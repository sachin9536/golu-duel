import { LIMITS } from './config.js';
import type {
  CombatEvent,
  PlayerIndex,
  PlayerState,
  ShieldSource,
  StatusEffect,
  StatusId,
} from './types.js';

export function totalShield(p: PlayerState): number {
  return p.shields.reduce((sum, s) => sum + s.amount, 0);
}

export function getStatus(p: PlayerState, id: StatusId): StatusEffect | undefined {
  return p.statuses.find((s) => s.id === id);
}

export function hasStatus(p: PlayerState, id: StatusId): boolean {
  return getStatus(p, id) !== undefined;
}

export function opponentOf(i: PlayerIndex): PlayerIndex {
  return i === 0 ? 1 : 0;
}

/** Round half upward (0.5 → 1). Inputs are non-negative in practice. */
export function roundHalfUp(n: number): number {
  // Guard against floating error such as 22.499999999 for 18 * 1.25.
  return Math.floor(n + 0.5 + 1e-9);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Deep clone of plain JSON data (engine state contains only JSON-safe values). */
export function cloneState<T>(value: T): T {
  return structuredClone(value);
}

/** Adds a shield instance, truncated so the combined shield never exceeds the cap. */
export function addShield(
  p: PlayerState,
  baseAmount: number,
  expiresAfterRound: number,
  source: ShieldSource,
  events: CombatEvent[],
  bonus: number,
): void {
  const requested = baseAmount + bonus;
  const room = Math.max(0, LIMITS.maxShield - totalShield(p));
  const amount = Math.min(requested, room);
  if (amount > 0) p.shields.push({ amount, expiresAfterRound, source });
  events.push({
    type: 'SHIELD_GAINED',
    player: p.index,
    source,
    amount,
    requested,
    expiresAfterRound,
    shieldTotal: totalShield(p),
  });
}

/** Absorbs damage from shields, soonest-expiring first. Returns the absorbed amount. */
export function absorbWithShields(p: PlayerState, damage: number): number {
  let remaining = damage;
  const order = p.shields
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.expiresAfterRound - b.s.expiresAfterRound || a.i - b.i);
  for (const { s } of order) {
    if (remaining <= 0) break;
    const take = Math.min(s.amount, remaining);
    s.amount -= take;
    remaining -= take;
  }
  p.shields = p.shields.filter((s) => s.amount > 0);
  return damage - remaining;
}

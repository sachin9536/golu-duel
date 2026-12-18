import type { PlayerIndex, PlayerState, StatusEffect, StatusId } from './types.js';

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

import { useSyncExternalStore } from 'react';

/** Whole seconds left until `deadlineIso` (rounded up, never below 0); null when there is no deadline. */
export function secondsLeft(deadlineIso: string | null, nowMs: number): number | null {
  if (deadlineIso === null) return null;
  const t = Date.parse(deadlineIso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.ceil((t - nowMs) / 1000));
}

/** Red under this many seconds. */
export const TIMER_URGENT_S = 10;

// A tiny shared clock: ticks every 250ms while at least one countdown is mounted.
let nowMs = Date.now();
function subscribe(onTick: () => void): () => void {
  nowMs = Date.now();
  const id = setInterval(() => {
    nowMs = Date.now();
    onTick();
  }, 250);
  return () => {
    clearInterval(id);
  };
}
const getNow = (): number => nowMs;
const noopSubscribe = (): (() => void) => () => undefined;

/** Ticks while `active`; the server stays the authority (it auto-locks Hesitate after the deadline). */
export function useCountdown(deadlineIso: string | null, active: boolean): number | null {
  const now = useSyncExternalStore(
    active && deadlineIso !== null ? subscribe : noopSubscribe,
    getNow,
    getNow,
  );
  return active ? secondsLeft(deadlineIso, now) : null;
}

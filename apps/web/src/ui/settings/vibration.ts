/** Phone vibration (Android only; iPhone Safari has no Vibration API). */
export function vibrationSupported(): boolean {
  try {
    return typeof globalThis.navigator.vibrate === 'function';
  } catch {
    return false;
  }
}

/** Vibrate if enabled and supported. Returns true when a pattern was sent. */
export function vibrate(enabled: boolean, pattern: number | number[]): boolean {
  if (!enabled || !vibrationSupported()) return false;
  try {
    return globalThis.navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

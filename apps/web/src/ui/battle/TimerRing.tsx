import { TIMER_URGENT_S } from './useCountdown';
import { cssVars } from './cssVars';

/** Circular countdown. Red under 10 seconds. The number is plain text so it never relies on colour. */
export function TimerRing({
  seconds,
  total,
  testId,
  size = 'md',
}: {
  seconds: number;
  total: number;
  testId: string;
  size?: 'sm' | 'md';
}) {
  const frac = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  const urgent = seconds < TIMER_URGENT_S;
  return (
    <span
      className={`bm-timer bm-timer--${size}${urgent ? ' is-urgent' : ''}`}
      data-testid={testId}
      data-urgent={urgent}
      role="timer"
      aria-label={`${seconds} seconds left to lock in`}
      style={cssVars({ '--frac': `${Math.round(frac * 360)}deg` })}
    >
      <b aria-hidden="true">{seconds}</b>
    </span>
  );
}

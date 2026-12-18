import { useEffect, useRef, useState } from 'react';
import { pct } from '../../lib/format';

/**
 * Counts the shown number toward `value` (ease-out). With `instant` the value is shown as-is.
 * The final state always equals `value`, so the HUD can never end up disagreeing with the server.
 */
export function useCountTo(value: number, instant: boolean): number {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const from = current.current;
    let raf = 0;
    const t0 = performance.now();
    const duration = instant ? 0 : 520;
    const step = (now: number): void => {
      const k = duration === 0 ? 1 : Math.min(1, (now - t0) / duration);
      const v = k >= 1 ? value : Math.round(from + (value - from) * (1 - (1 - k) ** 3));
      current.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    if (from === value) return undefined;
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [value, instant]);
  return instant ? value : shown;
}

/**
 * Game meter. HP gets an angled gradient fill with a delayed "ghost" trail and a hit flash; the
 * numeric value keeps `testId`. `readyText` swaps the label for a glowing banner at max.
 */
export function Bar({
  label,
  value,
  max,
  kind,
  testId,
  reducedMotion = false,
  readyText,
}: {
  label: string;
  value: number;
  max: number;
  kind: 'hp' | 'mana' | 'shield' | 'charge';
  testId: string;
  reducedMotion?: boolean;
  readyText?: string;
}) {
  const percent = max > 0 ? pct((value / max) * 100) : 0;
  const shown = useCountTo(value, reducedMotion);
  const [prev, setPrev] = useState(value);
  const [flash, setFlash] = useState(0);
  if (value !== prev) {
    setPrev(value);
    if (value < prev) setFlash((n) => n + 1);
  }
  const ready = readyText !== undefined && value >= max && max > 0;
  const low = kind === 'hp' && percent <= 30;
  const mid = kind === 'hp' && !low && percent <= 60;
  return (
    <div
      className={`bar bar--${kind}${ready ? ' is-ready' : ''}${low ? ' is-low' : ''}${mid ? ' is-mid' : ''}`}
      data-ready={ready}
    >
      <div className="bar__track">
        <div
          className="bar__track-bar"
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={value}
        >
          <div className="bar__ghost" style={{ width: `${percent}%` }} />
          <div className="bar__fill" style={{ width: `${percent}%` }} />
          {flash > 0 && <div key={flash} className="bar__flash" />}
          <div className="bar__shine" />
          {ready && <div className="bar__spark" />}
        </div>
        <div className="bar__label">
          <span className="bar__name">
            {ready ? (
              readyText
            ) : kind === 'hp' ? (
              <svg className="bar__heart" viewBox="0 0 24 22" aria-hidden="true">
                <path d="M12 21 C3 14 1 9 1 6.5 A5.5 5.5 0 0 1 12 4.5 A5.5 5.5 0 0 1 23 6.5 C23 9 21 14 12 21 Z" />
              </svg>
            ) : (
              label
            )}
          </span>
          <span className="bar__nums">
            <span className="bar__value" data-testid={testId}>
              {shown}
            </span>
            <span className="bar__max">/{max}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

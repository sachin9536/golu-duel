import { useEffect, useRef, useState } from 'react';
import type { LatestResolution } from '../../state/reducer';
import { clashAria, popsFromEvents, type ClashInfo, type Pop } from './clash';
import { cssVars } from './cssVars';

/**
 * Banner shown when both players have locked and the round is revealed: `[P1 move] VS [P2 move]`.
 * It is purely visual (pointer-events none) and the battle screen only starts the arena playback
 * once it is gone. Calm mode: no shake or zoom, just a fade.
 */
export function ClashBanner({
  info,
  names,
  mySlot,
  reducedMotion,
}: {
  info: ClashInfo;
  names: readonly [string, string];
  mySlot: 1 | 2;
  reducedMotion: boolean;
}) {
  const [a, b] = info.sides;
  const sideEl = (s: typeof a, cls: string) => (
    <span
      className={`bm-clash__move ${cls}${s.hesitated ? ' is-hesitate' : ''}`}
      style={cssVars({ '--card': s.color })}
      data-testid={`clash-move-${s.slot}`}
    >
      <span className="bm-clash__glyph" aria-hidden="true">
        {s.glyph}
      </span>
      <b>{s.label}</b>
      <i>{s.slot === mySlot ? 'you' : names[s.slot - 1]}</i>
    </span>
  );
  return (
    <div
      className={`bm-clash${reducedMotion ? ' is-calm' : ''}`}
      data-testid="clash-banner"
      role="status"
      aria-label={clashAria(info, names)}
    >
      {sideEl(a, 'bm-clash__move--l')}
      <span className="bm-clash__vs" aria-hidden="true">
        VS
      </span>
      {sideEl(b, 'bm-clash__move--r')}
    </div>
  );
}

const POP_START_MS = 350;
const POP_STEP_MS = 650;
const POP_HOLD_MS = 1500;

interface ActivePop extends Pop {
  id: string;
}

/**
 * Schedules the comic pop-ups of one resolution as soon as the arena starts playing it (`played`
 * changes). The very first value (a resolution that was already played before this screen
 * mounted) is ignored.
 */
export function usePops(played: LatestResolution | null): ActivePop[] {
  const [active, setActive] = useState<ActivePop[]>([]);
  const lastSeq = useRef(played?.seq ?? 0);
  const seq = played?.seq ?? 0;
  useEffect(() => {
    if (!played || seq === lastSeq.current) return undefined;
    lastSeq.current = seq;
    const pops = popsFromEvents(played.resolution.round, played.resolution.events);
    const timers: ReturnType<typeof setTimeout>[] = [];
    pops.forEach((p, i) => {
      const id = `${seq}:${p.key}`;
      timers.push(
        setTimeout(
          () => {
            setActive((cur) => [...cur.filter((x) => x.id !== id), { ...p, id }].slice(-3));
          },
          POP_START_MS + i * POP_STEP_MS,
        ),
        setTimeout(
          () => {
            setActive((cur) => cur.filter((x) => x.id !== id));
          },
          POP_START_MS + i * POP_STEP_MS + POP_HOLD_MS,
        ),
      );
    });
    return () => {
      timers.forEach(clearTimeout);
      setActive([]);
    };
    // `played` is identified by its seq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  return active;
}

export function PopHost({
  pops,
  names,
  mySlot,
}: {
  pops: readonly ActivePop[];
  names: readonly [string, string];
  mySlot: 1 | 2;
}) {
  return (
    <div className="bm-pops" aria-live="polite" data-testid="pop-host">
      {pops.map((p) => (
        <p
          key={p.id}
          className={`bm-pop bm-pop--${p.kind}`}
          data-testid={`pop-${p.kind}`}
          style={cssVars({ '--chip': p.color })}
        >
          <span className="bm-pop__glyph" aria-hidden="true">
            {p.glyph}
          </span>
          <b className="bm-pop__text">{p.text}</b>
          <i className="bm-pop__who">{p.slot === mySlot ? 'you' : names[p.slot - 1]}</i>
        </p>
      ))}
    </div>
  );
}

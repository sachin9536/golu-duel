import { useEffect, useRef } from 'react';
import type { Slot } from '@golu/shared';
import type { Bubble } from '../../state/reducer';

const BUBBLE_MS = 2800;

/** Speech bubbles over the arena. Text is always rendered as plain text nodes, even when muted. */
export function DialogueBubbles({
  bubbles,
  mySlot,
  onExpire,
}: {
  bubbles: Bubble[];
  mySlot: Slot;
  onExpire: (id: number) => void;
}) {
  // One timer per bubble id: adding a bubble must not restart the older bubbles' timers.
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  });
  useEffect(() => {
    const live = new Set(bubbles.map((b) => b.id));
    for (const [id, timer] of timers.current) {
      if (!live.has(id)) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
    }
    for (const b of bubbles) {
      if (timers.current.has(b.id)) continue;
      timers.current.set(
        b.id,
        setTimeout(() => {
          timers.current.delete(b.id);
          onExpireRef.current(b.id);
        }, BUBBLE_MS),
      );
    }
  }, [bubbles]);
  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);
  return (
    <div className="bubbles" aria-live="polite">
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className={`bubbles__col bubbles__col--${side}`}>
          {bubbles
            .filter((b) => (b.slot === mySlot ? 'left' : 'right') === side)
            .slice(-2)
            .map((b) => (
              <p
                key={b.id}
                className={`bubble bubble--${b.kind} bubble--${side}`}
                data-testid="dialogue-bubble"
                data-slot={b.slot}
                data-kind={b.kind}
              >
                {b.text}
              </p>
            ))}
        </div>
      ))}
    </div>
  );
}

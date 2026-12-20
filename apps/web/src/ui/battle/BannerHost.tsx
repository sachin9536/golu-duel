import { useEffect } from 'react';
import type { Banner } from '../../state/banners';
import { cssVars } from './cssVars';

/**
 * One banner at a time. The head of the queue shows for its own short hold, then the next one
 * follows. Sits below the HUD bars so it never covers them.
 */
export function BannerHost({
  banners,
  onDone,
  paused = false,
}: {
  banners: readonly Banner[];
  onDone: (id: number) => void;
  /** Hold the queue (nothing shown, no timer running), e.g. while the clash banner is up. */
  paused?: boolean;
}) {
  const head = paused ? null : (banners[0] ?? null);
  const id = head?.id ?? null;
  const ms = head?.ms ?? 0;
  useEffect(() => {
    if (id === null) return undefined;
    const t = setTimeout(() => {
      onDone(id);
    }, ms);
    return () => {
      clearTimeout(t);
    };
  }, [id, ms, onDone]);
  return (
    <div className="bm-banners" aria-live="polite">
      {head && (
        <p
          key={head.id}
          className={`bm-banner bm-banner--${head.kind}`}
          data-testid={head.kind === 'event' ? 'event-banner' : `banner-${head.kind}`}
          data-banner="true"
          style={cssVars({ '--chip': head.color })}
        >
          <span aria-hidden="true">{head.glyph}</span> {head.text}
        </p>
      )}
    </div>
  );
}

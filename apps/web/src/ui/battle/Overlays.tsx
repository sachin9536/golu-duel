import { useEffect } from 'react';
import { useApp } from '../../app/context';
import { playCue } from './cues';
import type { ActionEntry } from './actions';
import { cssVars } from './cssVars';
import { Sigil } from './Sigil';

export interface Slam {
  id: number;
  entry: ActionEntry;
}

const SLAM_MS = 1500;

/** "LOCKED IN!" stamp: the chosen card slams down in the centre with a banner. */
export function LockSlam({ slam, onDone }: { slam: Slam | null; onDone: (id: number) => void }) {
  const { audio, reducedMotion } = useApp();
  const id = slam?.id ?? null;
  useEffect(() => {
    if (id === null) return undefined;
    playCue(audio, 'banner');
    const t = setTimeout(
      () => {
        onDone(id);
      },
      reducedMotion ? 900 : SLAM_MS,
    );
    return () => {
      clearTimeout(t);
    };
  }, [id, audio, reducedMotion, onDone]);
  if (!slam) return null;
  const { entry } = slam;
  return (
    <div
      className="bt-slam"
      key={slam.id}
      aria-hidden="true"
      style={cssVars({ '--card': entry.color })}
    >
      {!reducedMotion && <span className="bt-slam__ring" />}
      {!reducedMotion && (
        <span className="bt-slam__card">
          <Sigil element={entry.element} actionId={entry.actionId} color={entry.color} />
          <b>{entry.name}</b>
        </span>
      )}
      <span className="bt-banner">LOCKED IN!</span>
    </div>
  );
}

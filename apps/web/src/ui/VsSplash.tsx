import { useContext, useEffect, useRef } from 'react';
import type { CharacterId } from '@golu/combat-engine';
import { CHARACTER_DISPLAY } from '@golu/shared';
import { AppContext } from '../app/context';
import { playUi } from '../lib/sfx';
import { CharacterArt } from './common/CharacterArt';

export interface VsSide {
  name: string;
  characterId: CharacterId | null;
}

export const VS_SPLASH_MS = 2200;
export const VS_SPLASH_REDUCED_MS = 600;

function Side({ side, which }: { side: VsSide; which: 'left' | 'right' }) {
  const d = side.characterId ? CHARACTER_DISPLAY[side.characterId] : null;
  return (
    <div
      className={`vs__side vs__side--${which}`}
      style={{ ['--char' as string]: d?.color ?? '#8f5bff' }}
    >
      <div className="vs__art">
        {side.characterId && (
          <CharacterArt
            id={side.characterId}
            size={190}
            facing={which === 'left' ? 'right' : 'left'}
            idle
          />
        )}
      </div>
      <div className="vs__plate">
        <span className="vs__name">{side.name}</span>
        {d && <span className="vs__char">{d.name}</span>}
      </div>
    </div>
  );
}

/** Full-screen "VS" intro: portraits slide in, lightning splits the screen, VS slams, FIGHT! */
export function VsSplash({
  left,
  right,
  onDone,
  reduced,
}: {
  left: VsSide;
  right: VsSide;
  onDone: () => void;
  reduced: boolean;
}) {
  const audio = useContext(AppContext)?.audio ?? null;
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const total = reduced ? VS_SPLASH_REDUCED_MS : VS_SPLASH_MS;
    const timers = [
      setTimeout(() => {
        done.current();
      }, total),
    ];
    if (!reduced) {
      playUi(audio, 'banner');
      timers.push(
        setTimeout(() => {
          playUi(audio, 'round_start');
        }, 1450),
      );
    }
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [audio, reduced]);

  return (
    <div
      className={`vs${reduced ? ' vs--reduced' : ''}`}
      data-testid="vs-splash"
      role="status"
      aria-label={`${left.name} versus ${right.name}. Fight!`}
    >
      <div className="vs__rays" aria-hidden="true" />
      <Side side={left} which="left" />
      <Side side={right} which="right" />
      <svg className="vs__bolt" viewBox="0 0 40 200" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M24 0 L12 54 L26 58 L8 110 L22 114 L10 200 L32 96 L18 92 L34 44 L22 40 Z"
          fill="#fff6a8"
          stroke="#ffe14d"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <div className="vs__flash" aria-hidden="true" />
      <div className="vs__vs" aria-hidden="true">
        VS
      </div>
      <div className="vs__fight" aria-hidden="true">
        FIGHT!
      </div>
    </div>
  );
}

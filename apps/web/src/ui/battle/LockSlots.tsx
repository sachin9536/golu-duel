import { useEffect, useRef } from 'react';
import { ACTIONS, type ActionId } from '@golu/combat-engine';
import { ACTION_DISPLAY, CATEGORY_DISPLAY, type MatchView } from '@golu/shared';
import { useApp } from '../../app/context';
import { otherPlayer } from '../../state/reducer';
import { playCue } from './cues';
import { cssVars } from './cssVars';
import { Sigil } from './Sigil';

export function CardFace({ actionId, small = false }: { actionId: ActionId; small?: boolean }) {
  const d = ACTION_DISPLAY[actionId];
  return (
    <span
      className={`bt-faceup${small ? ' bt-faceup--small' : ''}`}
      style={cssVars({ '--card': d.color })}
    >
      <span className="bt-faceup__art">
        <Sigil element={ACTIONS[actionId].element} actionId={actionId} color={d.color} />
      </span>
      <span className="bt-faceup__name">{d.name}</span>
    </span>
  );
}

/**
 * Waiting-state card slots under each portrait. Yours shows the locked card face-up; the
 * opponent's only ever shows a card back (hidden information) and wobbles with a chime when they lock.
 */
export function LockSlots({ view }: { view: MatchView }) {
  const { audio } = useApp();
  const locked = view.yourLockedAction;
  const opp = otherPlayer(view);
  const oppLocked = opp?.locked === true && view.phase === 'planning';
  const prev = useRef(oppLocked);
  useEffect(() => {
    if (oppLocked && !prev.current) playCue(audio, 'opponent_lock');
    prev.current = oppLocked;
  }, [oppLocked, audio]);

  return (
    <div className="bt-slots" aria-live="polite">
      <div className="bt-slot bt-slot--own">
        {locked !== null ? (
          <div className="bt-slot__card bt-slot__card--own" data-testid="own-locked">
            <CardFace actionId={locked} small />
            <span className="bt-slot__tag" aria-hidden="true">
              LOCKED
            </span>
            <span className="bt-slot__caption">
              You locked {ACTION_DISPLAY[locked].name} — waiting for opponent
            </span>
            {view.yourLockedPrediction !== null && (
              <span className="bt-slot__guess" data-testid="own-prediction">
                🎯 Your guess: {CATEGORY_DISPLAY[view.yourLockedPrediction].name}
              </span>
            )}
          </div>
        ) : (
          <div className="bt-slot__empty" aria-hidden="true">
            <span className="bt-slot__sil" />
          </div>
        )}
      </div>
      <div className="bt-slot bt-slot--opp">
        {oppLocked ? (
          <div className="bt-slot__card bt-slot__card--opp" data-testid="opponent-locked">
            <span className="bt-cardback" aria-hidden="true">
              <span className="bt-cardback__gem" />
            </span>
            <span className="bt-slot__tag bt-slot__tag--opp" aria-hidden="true">
              READY!
            </span>
            <span className="bt-slot__caption">Opponent has locked in</span>
          </div>
        ) : (
          <div className="bt-slot__empty" aria-hidden="true">
            <span className="bt-slot__sil" />
          </div>
        )}
      </div>
    </div>
  );
}

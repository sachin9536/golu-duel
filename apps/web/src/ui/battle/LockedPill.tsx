import { useEffect, useRef } from 'react';
import { ACTIONS } from '@golu/combat-engine';
import { ACTION_DISPLAY, CATEGORY_DISPLAY, type MatchView } from '@golu/shared';
import { useApp } from '../../app/context';
import type { BattlePhase } from '../../state/battlePhase';
import { otherPlayer } from '../../state/reducer';
import { playCue } from './cues';
import { cssVars } from './cssVars';
import { Sigil } from './Sigil';
import { TimerRing } from './TimerRing';

/**
 * Compact status pill shown once you have locked in: your chosen card face, "Waiting for
 * opponent…", and the turn timer when there is one. The opponent's choice is never shown, only
 * the fact that they are ready (a card back).
 */
export function LockedPill({
  view,
  phase,
  timer,
}: {
  view: MatchView;
  phase: BattlePhase;
  timer: number | null;
}) {
  const { audio } = useApp();
  const visible = phase === 'locked';
  const locked = view.yourLockedAction;
  const opp = otherPlayer(view);
  const oppLocked = opp?.locked === true && view.phase === 'planning';
  const prev = useRef(oppLocked);
  useEffect(() => {
    if (oppLocked && !prev.current) playCue(audio, 'opponent_lock');
    prev.current = oppLocked;
  }, [oppLocked, audio]);

  const oppChip = (
    <span className="bm-pill__opp" data-testid="opponent-locked">
      <span className="bt-cardback" aria-hidden="true">
        <span className="bt-cardback__gem" />
      </span>
      <span>Opponent has locked in</span>
    </span>
  );
  if (locked === null) {
    // Still choosing: only a small "opponent is ready" chip (never what they chose).
    return oppLocked && phase === 'choose' ? <div className="bm-oppchip">{oppChip}</div> : null;
  }
  const d = ACTION_DISPLAY[locked];
  const total = view.options.turnSeconds ?? 0;
  const guess = view.yourLockedPrediction;
  return (
    <div
      className={`bm-pill${visible ? ' is-in' : ''}`}
      aria-live="polite"
      inert={!visible}
      style={cssVars({ '--card': d.color })}
    >
      <div className="bm-pill__card" data-testid="own-locked">
        <span className="bm-pill__face">
          <Sigil element={ACTIONS[locked].element} actionId={locked} color={d.color} />
          {timer !== null && total > 0 && (
            <TimerRing seconds={timer} total={total} testId="pill-timer" size="sm" />
          )}
        </span>
        <span className="bm-pill__text">
          <b className="bm-pill__wait">Waiting for opponent…</b>
          <span className="bm-pill__sub">
            {d.name}
            {guess !== null && (
              <span data-testid="own-prediction"> · guess {CATEGORY_DISPLAY[guess].name}</span>
            )}
          </span>
        </span>
      </div>
      {oppLocked && oppChip}
    </div>
  );
}

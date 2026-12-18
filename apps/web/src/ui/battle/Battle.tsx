import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MatchView } from '@golu/shared';
import { Arena } from '../../game/Arena';
import { useApp, useClient } from '../../app/context';
import { myPlayer, otherPlayer } from '../../state/reducer';
import { Dialog } from '../common/Dialog';
import { ActionPanel } from './ActionPanel';
import { CombatLog } from './CombatLog';
import { DialogueBubbles } from './DialogueBubbles';
import { PlayerPanel } from './PlayerPanel';
import { TauntMenu } from './TauntMenu';
import { HudInfo } from './HudInfo';
import { LockSlots } from './LockSlots';
import { LockSlam, type Slam } from './Overlays';
import type { PlayerNames } from './formatEvent';
import type { ActionEntry } from './actions';
import { cssVars } from './cssVars';
import '../../styles/battle.css';
import '../../styles/battle-polish.css';
import '../../styles/battle-polish2.css';
import '../../styles/v2.css';

/** The HUD never lags the arena by more than this; then it snaps to the server view. */
const MAX_ANIMATION_WAIT_MS = 8000;

function RotateHint() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return globalThis.sessionStorage.getItem('golu.rotate-hint') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (dismissed) return undefined;
    const t = setTimeout(() => {
      setDismissed(true);
    }, 4000);
    return () => {
      clearTimeout(t);
    };
  }, [dismissed]);
  if (dismissed) return null;
  return (
    <div className="rotate-hint" data-testid="rotate-hint" role="note">
      <span aria-hidden="true">📱↻</span>
      <span>Rotate for a bigger arena</span>
      <button
        type="button"
        className="rotate-hint__x"
        aria-label="Dismiss rotate tip"
        onClick={() => {
          setDismissed(true);
          try {
            globalThis.sessionStorage.setItem('golu.rotate-hint', '1');
          } catch {
            /* ignore */
          }
        }}
      >
        ✕
      </button>
    </div>
  );
}

export function Battle({ view }: { view: MatchView }) {
  const { state, dispatch, reducedMotion } = useApp();
  const client = useClient();
  const [confirming, setConfirming] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [slam, setSlam] = useState<Slam | null>(null);
  const slamSeq = useRef(0);

  // While the arena plays a resolution the HUD keeps showing the previous view's numbers; the new
  // authoritative view is applied when the arena finishes (or after the cap), so bars drain right
  // after the impacts. Reduced motion shows the server view instantly.
  const [settled, setSettled] = useState(view);
  const hold = state.animating && !reducedMotion;
  if (!hold && settled !== view) setSettled(view);
  const hud = hold ? settled : view;

  const me = myPlayer(view);
  const opp = otherPlayer(view);
  const meShown = myPlayer(hud);
  const oppShown = otherPlayer(hud);

  const names: PlayerNames = useMemo(
    () => [view.players[0].displayName, view.players[1]?.displayName ?? 'Player 2'],
    [view.players],
  );

  useEffect(() => {
    if (!state.animating) return undefined;
    const t = setTimeout(() => {
      dispatch({ type: 'animation/done' });
    }, MAX_ANIMATION_WAIT_MS);
    return () => {
      clearTimeout(t);
    };
  }, [state.animating, state.latestResolution?.seq, dispatch]);

  const onResolutionDone = useCallback(() => {
    dispatch({ type: 'animation/done' });
  }, [dispatch]);
  const onExpire = useCallback(
    (id: number) => {
      dispatch({ type: 'bubble/expire', id });
    },
    [dispatch],
  );
  const onLocked = useCallback((entry: ActionEntry) => {
    slamSeq.current += 1;
    setSlam({ id: slamSeq.current, entry });
  }, []);
  const onSlamDone = useCallback((id: number) => {
    setSlam((s) => (s?.id === id ? null : s));
  }, []);

  if (!me || !opp || !meShown || !oppShown) return null;
  const finished = view.phase === 'finished';

  return (
    <main
      className="bt"
      data-testid="battle-screen"
      data-phase={view.phase}
      data-locked={view.yourLockedAction !== null}
    >
      <div className="bt-stage">
        <Arena
          view={view}
          resolution={state.latestResolution}
          viewerSlot={view.yourSlot}
          reducedMotion={reducedMotion}
          onResolutionDone={onResolutionDone}
        />
        <div className="bt-shade" aria-hidden="true" />
        <header className="bt-hud">
          <PlayerPanel
            player={me}
            shown={meShown}
            isYou
            reducedMotion={reducedMotion}
            round={hud.round}
          />
          <div className="bt-center">
            <div
              className="bt-round"
              data-testid="round-indicator"
              style={cssVars({ '--ring': finished ? 0 : 1 })}
            >
              <span className="bt-round__label">Round</span>
              <b className="bt-round__n" key={hud.round}>
                {hud.round}
              </b>
            </div>
            <HudInfo view={hud} round={hud.round} />
          </div>
          <PlayerPanel
            player={opp}
            shown={oppShown}
            isYou={false}
            reducedMotion={reducedMotion}
            round={hud.round}
          />
        </header>
        <LockSlots view={view} />
        <DialogueBubbles bubbles={state.bubbles} mySlot={view.yourSlot} onExpire={onExpire} />
        <LockSlam slam={slam} onDone={onSlamDone} />
        {!finished && !state.animating && <RotateHint />}
      </div>
      <ActionPanel
        view={view}
        onLocked={onLocked}
        tools={
          <>
            <TauntMenu view={view} />
            <CombatLog log={state.log} names={names} />
            {!finished && (
              <div className="bt-more">
                <button
                  type="button"
                  className="bt-tool bt-tool--more"
                  aria-label="More options"
                  aria-expanded={moreOpen}
                  onClick={() => {
                    setMoreOpen((o) => !o);
                  }}
                >
                  <span aria-hidden="true">⋯</span>
                </button>
                {moreOpen && (
                  <div className="bt-more__pop">
                    <button
                      type="button"
                      className="bt-tool bt-tool--flag"
                      data-testid="forfeit"
                      aria-label="Forfeit"
                      onClick={() => {
                        setMoreOpen(false);
                        setConfirming(true);
                      }}
                    >
                      <span aria-hidden="true">🏳️</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        }
      />
      {confirming && (
        <Dialog
          title="Forfeit this match?"
          testId="forfeit-dialog"
          onClose={() => {
            setConfirming(false);
          }}
        >
          <p>
            {opp.displayName} will be recorded as the winner. Closing the app or losing connection
            never forfeits — only this button does.
          </p>
          <div className="dialog__actions">
            <button
              type="button"
              className="btn btn--secondary"
              data-testid="forfeit-cancel"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep playing
            </button>
            <button
              type="button"
              className="btn btn--danger"
              data-testid="forfeit-confirm"
              onClick={() => {
                setConfirming(false);
                void client.forfeit(view.matchId);
              }}
            >
              Yes, forfeit
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}

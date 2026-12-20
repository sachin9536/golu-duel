import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MatchView } from '@golu/shared';
import { Arena } from '../../game/Arena';
import type { ArenaController, CatSide } from '../../game/types';
import { useApp, useClient } from '../../app/context';
import { isEventRound } from '@golu/combat-engine';
import { HAZARD_DISPLAY, ROUND_EVENT_DISPLAY, roundEventTitle } from '@golu/shared';
import { battlePhaseOf, stageModeOf } from '../../state/battlePhase';
import { myPlayer, otherPlayer } from '../../state/reducer';
import { haptic } from '../../lib/haptics';
import { Dialog } from '../common/Dialog';
import { ActionPanel } from './ActionPanel';
import { BannerHost } from './BannerHost';
import { ClashBanner, PopHost, usePops } from './ClashReveal';
import { clashDuration, clashFromEvents } from './clash';
import { playCue } from './cues';
import { CombatLog } from './CombatLog';
import { DialogueBubbles } from './DialogueBubbles';
import { HudCenter, HudFighter } from './Hud';
import { InfoSheet } from './InfoSheet';
import { LockedPill } from './LockedPill';
import { TauntMenu } from './TauntMenu';
import type { PlayerNames } from './formatEvent';
import { hapticForEvents } from './hapticCues';
import { useCountdown } from './useCountdown';
import '../../styles/battle.css';
import '../../styles/battle-polish.css';
import '../../styles/battle-polish2.css';
import '../../styles/v2.css';
import '../../styles/battle-mobile.css';
import '../../styles/battle-v22.css';

/** The HUD never lags the arena by more than this; then it snaps to the server view. */
const MAX_ANIMATION_WAIT_MS = 10_000;

/** The slim HUD bars cover the top of the stage; the drawer never overlaps it (the stage shrinks instead). */
const STAGE_INSETS = { top: 58, right: 0, bottom: 0, left: 0 } as const;

/** The rotate tip only makes sense on a portrait phone; CSS alone proved fragile across layers. */
const PORTRAIT_PHONE = '(orientation: portrait) and (max-width: 699px)';
function usePortraitPhone(): boolean {
  const query = (): boolean =>
    typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(PORTRAIT_PHONE).matches;
  const [portrait, setPortrait] = useState(query);
  useEffect(() => {
    if (typeof globalThis.matchMedia !== 'function') return undefined;
    const mq = globalThis.matchMedia(PORTRAIT_PHONE);
    const onChange = (): void => {
      setPortrait(mq.matches);
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);
  return portrait;
}

function RotateHint() {
  const portrait = usePortraitPhone();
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
  if (dismissed || !portrait) return null;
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
  const { state, dispatch, reducedMotion, audio } = useApp();
  const client = useClient();
  const [confirming, setConfirming] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  // While the arena plays a resolution the HUD keeps showing the previous view's numbers; the new
  // authoritative view is applied when the arena finishes (or after the cap), so bars drain right
  // after the impacts. Reduced motion shows the server view instantly.
  //
  // Clash reveal: when a resolution arrives both moves are shown as `P1 move VS P2 move` first. While
  // that banner is up the arena gets neither the resolution nor the new view, and playback starts
  // when it is gone. It ends by itself, and never outlives `animating` (a resync releases it).
  const latest = state.latestResolution;
  const [releasedSeq, setReleasedSeq] = useState(latest?.seq ?? 0);
  const clashInfo = useMemo(
    () => (latest ? clashFromEvents(latest.resolution.events) : null),
    [latest],
  );
  const latestSeq = latest?.seq ?? 0;
  const holding =
    latest !== null && latestSeq !== releasedSeq && clashInfo !== null && state.animating;
  useEffect(() => {
    if (!holding) return undefined;
    playCue(audio, 'card_flip');
    const t = setTimeout(() => {
      setReleasedSeq(latestSeq);
    }, clashDuration(reducedMotion));
    return () => {
      clearTimeout(t);
    };
  }, [holding, latestSeq, audio, reducedMotion]);
  const [settled, setSettled] = useState(view);
  const hold = (state.animating && !reducedMotion) || holding;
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

  const pops = usePops(holding ? null : latest);

  // Pet Savita Billi (cosmetic): your tap is shown at once and relayed; the opponent's pet arrives
  // as a signal in app state and is shown on their cat.
  const arenaRef = useRef<ArenaController | null>(null);
  const matchId = view.matchId;
  // The arena already pets the tapped cat itself; we only tell the opponent about our own cat.
  const onCatTap = useCallback(
    (side: CatSide) => {
      if (side === 'self') void client.petCat(matchId);
    },
    [client, matchId],
  );
  const catPet = state.catPet;
  const lastPetSeq = useRef(catPet?.seq ?? 0);
  const mySlotNow = view.yourSlot;
  useEffect(() => {
    if (!catPet || catPet.seq === lastPetSeq.current) return;
    lastPetSeq.current = catPet.seq;
    // Your own pet is echoed back by the server; the arena already showed it.
    if (catPet.fromSlot !== mySlotNow) arenaRef.current?.petCat?.('opponent');
  }, [catPet, mySlotNow]);

  const phase = battlePhaseOf(view, state.animating);
  const planning = view.phase === 'planning' && view.status === 'active';
  const timer = useCountdown(view.roundDeadline, planning && phase !== 'watch');

  useEffect(() => {
    if (!state.animating) return undefined;
    const t = setTimeout(() => {
      dispatch({ type: 'animation/done' });
    }, MAX_ANIMATION_WAIT_MS);
    return () => {
      clearTimeout(t);
    };
  }, [state.animating, state.latestResolution?.seq, dispatch]);

  // One banner queue: the round event and an upcoming hazard are announced once per round, after
  // the previous round's animation (the HUD view is the settled one).
  const hudRound = hud.round;
  const hudEvent = hud.roundEvent;
  const hudWarning = hud.hazardWarning;
  const hudActive = hud.status === 'active' && hud.phase === 'planning';
  const hudMatch = hud.matchId;
  useEffect(() => {
    if (!hudActive) return;
    if (hudEvent !== null && isEventRound(hudRound)) {
      const d = ROUND_EVENT_DISPLAY[hudEvent.id];
      dispatch({
        type: 'banner/push',
        banner: {
          key: `e:${hudMatch}:${hudRound}`,
          kind: 'event',
          glyph: d.glyph,
          text: roundEventTitle(hudEvent),
          color: d.color,
          ms: 1700,
        },
      });
    }
    if (hudWarning !== null) {
      const h = HAZARD_DISPLAY[hudWarning.hazardId];
      dispatch({
        type: 'banner/push',
        banner: {
          key: `w:${hudMatch}:${hudWarning.onRound}`,
          kind: 'hazard',
          glyph: h.glyph,
          text: `${h.name} next round!`,
          color: h.color,
          ms: 1900,
        },
      });
    }
  }, [hudActive, hudMatch, hudRound, hudEvent, hudWarning, dispatch]);

  // Phone vibration for the big moments of a resolution (no-op without support or when off).
  const resolutionSeq = state.latestResolution?.seq ?? 0;
  const latestEvents = state.latestResolution?.resolution.events;
  const mySlot = view.yourSlot;
  useEffect(() => {
    if (resolutionSeq === 0 || !latestEvents) return;
    const kind = hapticForEvents(latestEvents, mySlot === 1 ? 0 : 1);
    if (kind !== null) haptic(kind, { settings: state.settings, reducedMotion });
    // Fires once per resolution only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolutionSeq]);

  const onResolutionDone = useCallback(() => {
    dispatch({ type: 'animation/done' });
  }, [dispatch]);
  const onExpire = useCallback(
    (id: number) => {
      dispatch({ type: 'bubble/expire', id });
    },
    [dispatch],
  );
  const onBannerDone = useCallback(
    (id: number) => {
      dispatch({ type: 'banner/shift', id });
    },
    [dispatch],
  );
  const closeInfo = useCallback(() => {
    setInfoOpen(false);
  }, []);

  if (!me || !opp || !meShown || !oppShown) return null;
  const finished = view.phase === 'finished';
  const eventActive = hud.roundEvent !== null && isEventRound(hud.round);

  return (
    <main
      className="bt bm"
      data-testid="battle-screen"
      data-phase={view.phase}
      data-stage={phase}
      data-locked={view.yourLockedAction !== null}
      data-sudden={view.suddenDeath}
      data-timer={timer !== null}
      data-reduced={reducedMotion}
    >
      <div className="bm-stage">
        <Arena
          view={holding ? settled : view}
          stageMode={stageModeOf(phase)}
          stageInsets={STAGE_INSETS}
          resolution={holding ? null : latest}
          viewerSlot={view.yourSlot}
          reducedMotion={reducedMotion}
          onResolutionDone={onResolutionDone}
          onCatTap={onCatTap}
          controllerOut={arenaRef}
        />
        <div className="bt-shade" aria-hidden="true" />
        <header className="bm-hud">
          <HudFighter
            player={me}
            shown={meShown}
            isYou
            maxHealth={hud.maxHealth}
            reducedMotion={reducedMotion}
          />
          <HudCenter
            view={hud}
            round={hud.round}
            finished={finished}
            eventActive={eventActive}
            timer={timer}
            onInfo={() => {
              setInfoOpen(true);
            }}
          />
          <HudFighter
            player={opp}
            shown={oppShown}
            isYou={false}
            maxHealth={hud.maxHealth}
            reducedMotion={reducedMotion}
          />
        </header>
        <BannerHost banners={state.banners} onDone={onBannerDone} paused={holding} />
        {holding && (
          <ClashBanner
            key={latestSeq}
            info={clashInfo}
            names={names}
            mySlot={view.yourSlot}
            reducedMotion={reducedMotion}
          />
        )}
        <PopHost pops={pops} names={names} mySlot={view.yourSlot} />
        <DialogueBubbles bubbles={state.bubbles} mySlot={view.yourSlot} onExpire={onExpire} />
        {!finished && phase === 'choose' && <RotateHint />}
      </div>
      <ActionPanel view={view} collapsed={phase !== 'choose'} />
      <LockedPill view={view} phase={phase} timer={timer} />
      <div className="bm-tools" inert={phase === 'watch'}>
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
      </div>
      {infoOpen && <InfoSheet view={hud} round={hud.round} onClose={closeInfo} />}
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

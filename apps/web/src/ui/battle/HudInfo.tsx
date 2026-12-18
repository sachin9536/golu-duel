import { useState } from 'react';
import { CHARACTERS, ROUND_EVENT_CONFIG, isEventRound } from '@golu/combat-engine';
import {
  ARENA_DISPLAY,
  PASSIVE_DISPLAY,
  ROUND_EVENT_DISPLAY,
  CHARACTER_DISPLAY,
  roundEventTitle,
  SURGE_ELEMENT_DISPLAY,
  type CombatantView,
  type MatchView,
  type MatchPlayerView,
} from '@golu/shared';
import { cssVars } from './cssVars';

/** Rounds until the next event round after `round` (0 if `round` itself is one). */
export function roundsUntilNextEvent(round: number): number {
  const n = ROUND_EVENT_CONFIG.everyNRounds;
  return (n - (round % n)) % n;
}

type Open = 'arena' | 'event' | null;

/**
 * Arena chip, round-event chip and a tap-to-explain panel. Nothing relies on hover: a tap on a chip
 * toggles the explanation, a tap on the panel closes it.
 */
export function HudInfo({ view, round }: { view: MatchView; round: number }) {
  const [open, setOpen] = useState<Open>(null);
  const arena = ARENA_DISPLAY[view.arena.id];
  const event = view.roundEvent;
  const evDisplay = event ? ROUND_EVENT_DISPLAY[event.id] : null;
  const eventActive = event !== null && isEventRound(round);
  const until = roundsUntilNextEvent(round);
  const nextText =
    until === 0
      ? 'An event is announced at the start of this round.'
      : `Next event in ${until} ${until === 1 ? 'round' : 'rounds'}`;
  const toggle = (which: Exclude<Open, null>): void => {
    setOpen((o) => (o === which ? null : which));
  };
  return (
    <>
      <div className="bt-chips">
        <button
          type="button"
          className="bt-hudchip"
          data-testid="arena-chip"
          aria-expanded={open === 'arena'}
          aria-label={`Arena: ${arena.name}. Tap for modifiers.`}
          style={cssVars({ '--chip': arena.color })}
          onClick={() => {
            toggle('arena');
          }}
        >
          <span aria-hidden="true">{arena.glyph}</span>
        </button>
        <button
          type="button"
          className={`bt-hudchip${eventActive ? ' is-event' : ''}`}
          data-testid="event-chip"
          data-active={eventActive}
          aria-expanded={open === 'event'}
          aria-label={
            eventActive ? `Round event: ${roundEventTitle(event)}` : `Round events. ${nextText}`
          }
          style={cssVars({ '--chip': evDisplay?.color ?? '#8f8fb8' })}
          onClick={() => {
            toggle('event');
          }}
        >
          {eventActive && evDisplay ? (
            <span aria-hidden="true">{evDisplay.glyph}</span>
          ) : (
            <span className="bt-hudchip__n" aria-hidden="true">
              {until === 0 ? '!' : until}
            </span>
          )}
        </button>
      </div>
      {eventActive && evDisplay && (
        <p
          className="bt-eventbanner"
          data-testid="event-banner"
          style={cssVars({ '--chip': evDisplay.color })}
        >
          <span aria-hidden="true">{evDisplay.glyph}</span> {roundEventTitle(event)}
        </p>
      )}
      {open !== null && (
        <div
          className="bt-explain"
          role="note"
          data-testid="hud-explain"
          onClick={() => {
            setOpen(null);
          }}
        >
          {open === 'arena' ? (
            <>
              <strong>
                {arena.glyph} {arena.name}
              </strong>
              <p>{arena.flavour}</p>
              <ul data-testid="arena-modifiers">
                {arena.modifiers.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </>
          ) : eventActive && evDisplay ? (
            <>
              <strong>
                {evDisplay.glyph} {roundEventTitle(event)}
              </strong>
              <p>{evDisplay.description}</p>
              {event.element !== null && (
                <p>
                  Surging element: {SURGE_ELEMENT_DISPLAY[event.element].glyph}{' '}
                  {SURGE_ELEMENT_DISPLAY[event.element].name}
                </p>
              )}
              <p data-testid="event-next">{nextText}</p>
            </>
          ) : (
            <>
              <strong>Round events</strong>
              <p>A random event shakes up every third round.</p>
              <p data-testid="event-next">{nextText}</p>
            </>
          )}
          <small>Tap to close</small>
        </div>
      )}
    </>
  );
}

/** Passive progress: stack pips, Unbreakable ready/used, Elusive active. Tap to explain. */
export function PassiveBadge({
  player,
  combat,
  round,
}: {
  player: MatchPlayerView;
  combat: CombatantView;
  round: number;
}) {
  const [open, setOpen] = useState(false);
  if (!player.characterId) return null;
  const passiveId = CHARACTERS[player.characterId].passive;
  const d = PASSIVE_DISPLAY[passiveId];
  const p = combat.passive;
  let state: string | null = null;
  if (passiveId === 'unbreakable') state = p.unbreakableUsed ? 'Used' : 'Ready';
  if (passiveId === 'elusive_presence' && p.elusiveRound !== null && p.elusiveRound >= round)
    state = p.elusiveRound === round ? 'Elusive +4' : 'Elusive next round';
  const slot = player.slot;
  return (
    <div className="bt-passive-wrap">
      <button
        type="button"
        className={`bt-passive${open ? ' is-open' : ''}${state === 'Ready' || state?.startsWith('Elusive') ? ' is-hot' : ''}`}
        data-testid={`passive-${slot}`}
        aria-expanded={open}
        aria-label={`${d.name}${d.stackLabel ? `, ${p.stacks} ${d.stackLabel}` : ''}${state ? `, ${state}` : ''}. Tap for the rule.`}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <span aria-hidden="true">{d.glyph}</span>
        <span className="bt-passive__name">
          {CHARACTER_DISPLAY[player.characterId].passiveName}
        </span>
        {d.maxStacks !== null && (
          <span
            className="bt-passive__pips"
            data-testid={`passive-pips-${slot}`}
            data-stacks={p.stacks}
            aria-hidden="true"
          >
            {Array.from({ length: d.maxStacks }, (_, i) => (
              <i key={i} className={i < p.stacks ? 'is-on' : ''} />
            ))}
          </span>
        )}
        {state !== null && (
          <b className="bt-passive__state" data-testid={`passive-state-${slot}`}>
            {state}
          </b>
        )}
      </button>
      {open && (
        <p className="chip__tip" role="note" data-testid={`passive-tip-${slot}`}>
          <strong>{d.name}.</strong> {d.rule}
          {d.stackLabel ? ` ${d.stackLabel}: ${p.stacks}/${d.maxStacks ?? 0}.` : ''}
        </p>
      )}
    </div>
  );
}

/** Whether a guess can be attached this round (public info, so shown for both fighters). */
export function PredictionBadge({
  combat,
  round,
  slot,
}: {
  combat: CombatantView;
  round: number;
  slot: number;
}) {
  const ready = combat.predictionReadyOnRound <= round;
  return (
    <span
      className={`bt-guessbadge${ready ? ' is-ready' : ' is-locked'}`}
      data-testid={`prediction-state-${slot}`}
      data-ready={ready}
    >
      <span aria-hidden="true">🎯</span>{' '}
      {ready ? 'Guess ready' : `Guess back in round ${combat.predictionReadyOnRound}`}
    </span>
  );
}

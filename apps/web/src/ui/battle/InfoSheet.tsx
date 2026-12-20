import { useEffect, useRef, type ReactNode } from 'react';
import { CHARACTERS, ROUND_EVENT_CONFIG, isEventRound } from '@golu/combat-engine';
import {
  ACTION_DISPLAY,
  ARENA_DISPLAY,
  CAT_SKIN_DISPLAY,
  CHARACTER_DISPLAY,
  BILLI_SLASH_DISPLAY,
  COMBO_DISPLAY,
  OVERDRIVE_DISPLAY,
  HAZARD_CADENCE_TEXT,
  HAZARD_DISPLAY,
  MODE_DISPLAY,
  PASSIVE_DISPLAY,
  ROUND_EVENT_DISPLAY,
  STATUS_DISPLAY,
  SUDDEN_DEATH_DISPLAY,
  SURGE_ELEMENT_DISPLAY,
  TURN_TIMER_DISPLAY,
  matchOptionsLabel,
  roundEventTitle,
  type CombatantView,
  type MatchPlayerView,
  type MatchView,
} from '@golu/shared';
import { otherPlayer } from '../../state/reducer';
import { cssVars } from './cssVars';
import { FREE_READ_COPY } from './guess';

/** Rounds until the next event round after `round` (0 if `round` itself is one). */
export function roundsUntilNextEvent(round: number): number {
  const n = ROUND_EVENT_CONFIG.everyNRounds;
  return (n - (round % n)) % n;
}

function PassiveRow({
  player,
  combat,
  round,
}: {
  player: MatchPlayerView;
  combat: CombatantView;
  round: number;
}) {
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
    <li className="bm-info__passive" data-testid={`passive-${slot}`}>
      <div className="bm-info__row">
        <span aria-hidden="true">{d.glyph}</span>
        <strong>
          {player.displayName}: {CHARACTER_DISPLAY[player.characterId].passiveName}
        </strong>
        {d.maxStacks !== null && (
          <span
            className="bm-pips"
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
          <b className="bm-info__state" data-testid={`passive-state-${slot}`}>
            {state}
          </b>
        )}
      </div>
      <p data-testid={`passive-tip-${slot}`}>
        {d.rule}
        {d.stackLabel ? ` ${d.stackLabel}: ${p.stacks}/${d.maxStacks ?? 0}.` : ''}
      </p>
    </li>
  );
}

function Section({
  title,
  glyph,
  children,
  testId,
}: {
  title: string;
  glyph?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section className="bm-info__sec" data-testid={testId}>
      <h3>
        {glyph !== undefined && <span aria-hidden="true">{glyph} </span>}
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * The single info sheet: arena rules, round event, hazard (warning and schedule), both passives,
 * statuses, the guess state, combos, the opponent's revealed spellbook and the match options.
 * A bottom sheet in portrait and a side sheet in landscape (CSS).
 */
export function InfoSheet({
  view,
  round,
  onClose,
}: {
  view: MatchView;
  round: number;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const arena = ARENA_DISPLAY[view.arena.id];
  const hazard = Object.values(HAZARD_DISPLAY).find((h) => h.arenaId === view.arena.id) ?? null;
  const warning = view.hazardWarning;
  const event = view.roundEvent;
  const evDisplay = event ? ROUND_EVENT_DISPLAY[event.id] : null;
  const eventActive = event !== null && isEventRound(round);
  const until = roundsUntilNextEvent(round);
  const nextText =
    until === 0
      ? 'An event is announced at the start of this round.'
      : `Next event in ${until} ${until === 1 ? 'round' : 'rounds'}`;
  const opp = otherPlayer(view);
  const oppBook = opp?.loadout ?? null;
  const timer = view.options.turnSeconds === null ? 'off' : '30';

  return (
    <div className="bt-sheet-backdrop bm-info-backdrop" onClick={onClose}>
      <div
        className="bt-sheet bm-info-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Battle info"
        data-testid="info-sheet"
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div className="bt-sheet__head">
          <h2 className="bt-sheet__title">Battle info</h2>
          <button
            ref={closeRef}
            type="button"
            className="bt-sheet__close"
            data-testid="info-close"
            aria-label="Close battle info"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        <div className="bm-info__scroll">
          {warning && (
            <Section title="Hazard warning" glyph="⚠️" testId="info-hazard-warning">
              <p
                className="bm-info__warn"
                style={cssVars({ '--chip': HAZARD_DISPLAY[warning.hazardId].color })}
              >
                <strong>
                  {HAZARD_DISPLAY[warning.hazardId].glyph} {HAZARD_DISPLAY[warning.hazardId].name}
                </strong>{' '}
                hits in round {warning.onRound}. {HAZARD_DISPLAY[warning.hazardId].warning}
              </p>
            </Section>
          )}
          <Section title={arena.name} glyph={arena.glyph} testId="info-arena">
            <p>{arena.flavour}</p>
            <ul data-testid="arena-modifiers">
              {arena.modifiers.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </Section>
          {hazard && (
            <Section title={`Hazard: ${hazard.name}`} glyph={hazard.glyph} testId="info-hazard">
              <p>{hazard.effect}</p>
              <p>
                {HAZARD_CADENCE_TEXT}. The round before, a warning icon pulses on the info button.
              </p>
            </Section>
          )}
          <Section
            title={eventActive ? roundEventTitle(event) : 'Round events'}
            glyph={eventActive && evDisplay !== null ? evDisplay.glyph : '🎲'}
            testId="info-event"
          >
            {eventActive && evDisplay !== null ? (
              <>
                <p>{evDisplay.description}</p>
                {event.element !== null && (
                  <p>
                    Surging element: {SURGE_ELEMENT_DISPLAY[event.element].glyph}{' '}
                    {SURGE_ELEMENT_DISPLAY[event.element].name}
                  </p>
                )}
              </>
            ) : (
              <p>A random event shakes up every third round.</p>
            )}
            <p data-testid="event-next">{nextText}</p>
          </Section>
          <Section title="Passives, guesses and Overdrive" glyph="✨" testId="info-passives">
            <ul className="bm-info__list">
              {view.players.map((p) =>
                p?.combat ? (
                  <PassiveRow key={p.slot} player={p} combat={p.combat} round={round} />
                ) : null,
              )}
            </ul>
            <p data-testid="info-free-read">
              <strong>
                <span aria-hidden="true">🎯 </span>
                {FREE_READ_COPY.name}.
              </strong>{' '}
              {FREE_READ_COPY.rule}
            </p>
            <p data-testid="info-overdrive">
              <strong>
                <span aria-hidden="true">{OVERDRIVE_DISPLAY.glyph} </span>
                {OVERDRIVE_DISPLAY.name}.
              </strong>{' '}
              {OVERDRIVE_DISPLAY.summary}
            </p>
            <ul className="bm-info__list">
              {view.players.map((p) =>
                p?.combat?.overdrive === true ? (
                  <li
                    key={p.slot}
                    className="bm-info__row"
                    data-testid={`overdrive-state-${p.slot}`}
                  >
                    <span aria-hidden="true">{OVERDRIVE_DISPLAY.glyph}</span>
                    <span>{p.displayName}: Overdrive (+1 mana each round)</span>
                  </li>
                ) : null,
              )}
            </ul>
            <p data-testid="info-billi-slash">
              <strong>
                <span aria-hidden="true">🐱 </span>
                {BILLI_SLASH_DISPLAY.name}.
              </strong>{' '}
              {BILLI_SLASH_DISPLAY.summary}
            </p>
            {view.players.some((p) => p?.combat?.billiCompanion) && (
              <ul className="bm-info__list">
                {view.players.map((p) =>
                  p?.combat?.billiCompanion ? (
                    <li
                      key={p.slot}
                      className="bm-info__row"
                      data-testid={`billi-${p.slot}`}
                      data-skin={p.catSkin}
                      style={cssVars({ '--skin': CAT_SKIN_DISPLAY[p.catSkin].color })}
                    >
                      <span aria-hidden="true">🐱</span>
                      <span>
                        {p.displayName}: Savita Billi{p.combat.billiGuard ? ' on guard' : ''}
                      </span>
                    </li>
                  ) : null,
                )}
              </ul>
            )}
          </Section>
          {view.players.some((p) => (p?.combat?.statuses.length ?? 0) > 0) && (
            <Section title="Status effects" glyph="🌀" testId="info-statuses">
              <ul className="bm-info__list">
                {view.players.flatMap((p) =>
                  (p?.combat?.statuses ?? []).map((s) => (
                    <li key={`${p?.slot ?? 0}-${s.id}`} className="bm-info__row">
                      <span aria-hidden="true">{STATUS_DISPLAY[s.id].glyph}</span>
                      <span>
                        <strong>
                          {p?.displayName}: {STATUS_DISPLAY[s.id].name}.
                        </strong>{' '}
                        {STATUS_DISPLAY[s.id].description}
                      </span>
                    </li>
                  )),
                )}
              </ul>
            </Section>
          )}
          <Section title="Element combos" glyph="💥" testId="info-combos">
            <ul className="bm-info__list">
              {Object.entries(COMBO_DISPLAY).map(([id, c]) => (
                <li key={id} className="bm-info__row" style={cssVars({ '--chip': c.color })}>
                  <span aria-hidden="true">{c.glyph}</span>
                  <span>
                    <strong>{c.name}.</strong> {c.rule}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            title={`${opp?.displayName ?? 'Opponent'}'s spellbook`}
            glyph="📖"
            testId="info-spellbook"
          >
            {oppBook ? (
              <ul className="bm-info__chips" data-testid="opponent-spellbook">
                {oppBook.map((id) => (
                  <li key={id} style={cssVars({ '--card': ACTION_DISPLAY[id].color })}>
                    <span aria-hidden="true">{ACTION_DISPLAY[id].glyph}</span>{' '}
                    {ACTION_DISPLAY[id].name}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Not revealed yet. Both spellbooks are shown once the match starts.</p>
            )}
          </Section>
          <Section
            title="Match"
            glyph={MODE_DISPLAY[view.options.mode].glyph}
            testId="info-options"
          >
            <p data-testid="match-options">{matchOptionsLabel(view.options)}</p>
            <p>{MODE_DISPLAY[view.options.mode].summary}</p>
            <p>{TURN_TIMER_DISPLAY[timer].summary}</p>
            <p>
              <strong>
                {SUDDEN_DEATH_DISPLAY.glyph} {SUDDEN_DEATH_DISPLAY.name}.
              </strong>{' '}
              {SUDDEN_DEATH_DISPLAY.rule}
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}

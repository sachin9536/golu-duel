import { useState, type ReactNode } from 'react';
import { LIMITS } from '@golu/combat-engine';
import {
  CHARACTER_DISPLAY,
  HAZARD_DISPLAY,
  OVERDRIVE_DISPLAY,
  ROUND_EVENT_DISPLAY,
  STATUS_DISPLAY,
  SUDDEN_DEATH_DISPLAY,
  roundEventTitle,
  type MatchPlayerView,
  type MatchView,
} from '@golu/shared';
import { Avatar } from '../common/Avatar';
import { useCountTo } from '../common/Bar';
import { CharacterArt } from '../common/CharacterArt';
import { pct } from '../../lib/format';
import { cssVars } from './cssVars';
import { TimerRing } from './TimerRing';

function SlimBar({
  kind,
  label,
  value,
  max,
  testId,
  reducedMotion,
  extra,
}: {
  kind: 'hp' | 'mana' | 'charge';
  label: string;
  value: number;
  max: number;
  testId: string;
  reducedMotion: boolean;
  extra?: ReactNode;
}) {
  const shown = useCountTo(value, reducedMotion);
  const percent = max > 0 ? pct((value / max) * 100) : 0;
  const low = kind === 'hp' && percent <= 30;
  const ready = kind === 'charge' && value >= max && max > 0;
  return (
    <div
      className={`bm-bar bm-bar--${kind}${low ? ' is-low' : ''}${ready ? ' is-ready' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <i className="bm-bar__ghost" style={{ width: `${percent}%` }} />
      <i className="bm-bar__fill" style={{ width: `${percent}%` }} />
      <span className="bm-bar__txt">
        <span className="bm-bar__tag" aria-hidden="true">
          {kind === 'hp' ? '♥' : kind === 'mana' ? '✦' : '★'}
        </span>
        <span className="bm-bar__nums">
          <span data-testid={testId}>{shown}</span>
          <span className="bm-bar__max">/{max}</span>
        </span>
        {extra}
      </span>
    </div>
  );
}

/**
 * Slim fighter bar: portrait, name, HP, mana and ultimate only. Status glyphs are small
 * indicators; everything else (passives, guess state, Savita Billi) lives in the info sheet.
 */
export function HudFighter({
  player,
  shown,
  isYou,
  maxHealth,
  reducedMotion,
}: {
  player: MatchPlayerView;
  shown: MatchPlayerView;
  isYou: boolean;
  maxHealth: number;
  reducedMotion: boolean;
}) {
  const c = shown.combat;
  const hp = c?.health ?? 0;
  const [prevHp, setPrevHp] = useState(hp);
  const [hurt, setHurt] = useState(0);
  if (hp !== prevHp) {
    setPrevHp(hp);
    if (hp < prevHp) setHurt((n) => n + 1);
  }
  const char = player.characterId ? CHARACTER_DISPLAY[player.characterId] : null;
  return (
    <section
      className={`bm-fighter ${isYou ? 'bm-fighter--you' : 'bm-fighter--opp'}`}
      data-testid={`player-panel-${player.slot}`}
      aria-label={`${player.displayName}${isYou ? ' (you)' : ''}${char ? `, ${char.name}` : ''}`}
      style={cssVars({ '--accent': char?.color ?? '#8f5bff' })}
    >
      <div className={`bm-fighter__medal${hurt > 0 ? ' is-hurt' : ''}`} key={hurt}>
        {player.characterId ? (
          <CharacterArt id={player.characterId} size={64} facing={isYou ? 'right' : 'left'} />
        ) : (
          <Avatar id={player.avatarId} size={32} />
        )}
        <span
          className={`bm-fighter__dot ${player.online ? 'is-on' : 'is-off'}`}
          role="img"
          aria-label={player.online ? 'Online' : 'Offline'}
        />
      </div>
      <div className="bm-fighter__body">
        <div className="bm-fighter__id">
          <strong className="bm-fighter__name" data-testid={`player-name-${player.slot}`}>
            {player.displayName}
          </strong>
          <span
            className={`bm-fighter__lock${player.locked ? ' is-locked' : ''}`}
            data-testid={`lock-state-${player.slot}`}
            data-locked={player.locked}
          >
            <i className="bm-fighter__lockdot" aria-hidden="true" />
            <span className="sr-only">{player.locked ? 'Locked in' : 'Choosing…'}</span>
          </span>
          {c && (
            <span
              className={`bm-fighter__shield${c.shield === 0 ? ' is-zero' : ''}`}
              title="Shield"
            >
              <span aria-hidden="true">🛡</span>
              <b data-testid={`shield-${player.slot}`}>{c.shield}</b>
              <span className="sr-only"> shield</span>
            </span>
          )}
          {c?.overdrive === true && (
            <span
              className="bm-fighter__overdrive"
              data-testid={`overdrive-${player.slot}`}
              style={cssVars({ '--chip': OVERDRIVE_DISPLAY.color })}
              aria-label={`${OVERDRIVE_DISPLAY.name}: +1 mana each round`}
            >
              <span aria-hidden="true">{OVERDRIVE_DISPLAY.glyph}</span>
              <span aria-hidden="true">OVERDRIVE (+1 MANA)</span>
            </span>
          )}
          {c && c.statuses.length > 0 && (
            <ul className="bm-st" aria-label="Status effects">
              {c.statuses.slice(0, 4).map((s) => (
                <li
                  key={s.id}
                  data-testid={`status-${player.slot}-${s.id}`}
                  aria-label={`${STATUS_DISPLAY[s.id].name}: ${STATUS_DISPLAY[s.id].description}`}
                >
                  <span aria-hidden="true">{STATUS_DISPLAY[s.id].glyph}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {c && (
          <>
            <SlimBar
              kind="hp"
              label="HP"
              value={c.health}
              max={maxHealth}
              testId={`hp-${player.slot}`}
              reducedMotion={reducedMotion}
            />
            <div className="bm-fighter__pair">
              <SlimBar
                kind="mana"
                label="Mana"
                value={c.mana}
                max={LIMITS.maxMana}
                testId={`mana-${player.slot}`}
                reducedMotion={reducedMotion}
              />
              <SlimBar
                kind="charge"
                label="Ultimate"
                value={c.ultimateCharge}
                max={LIMITS.maxUltimateCharge}
                testId={`charge-${player.slot}`}
                reducedMotion={reducedMotion}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** Round number, optional turn timer and the one ⓘ button (shows a pulsing hazard or event icon when relevant). */
export function HudCenter({
  view,
  round,
  finished,
  eventActive,
  timer,
  onInfo,
}: {
  view: MatchView;
  round: number;
  finished: boolean;
  eventActive: boolean;
  timer: number | null;
  onInfo: () => void;
}) {
  const warning = view.hazardWarning;
  const hazard = warning ? HAZARD_DISPLAY[warning.hazardId] : null;
  const event = view.roundEvent;
  const evDisplay = event ? ROUND_EVENT_DISPLAY[event.id] : null;
  const alert = hazard ? 'hazard' : eventActive ? 'event' : 'none';
  const label = hazard
    ? `${hazard.name} warning. Tap for details.`
    : eventActive && event
      ? `Round event: ${roundEventTitle(event)}. Tap for details.`
      : 'Battle info: arena, passives, combos and rules';
  const total = view.options.turnSeconds ?? 0;
  return (
    <div className="bm-center">
      <div
        className={`bm-round${view.suddenDeath ? ' is-sudden' : ''}`}
        data-testid="round-indicator"
        data-finished={finished}
      >
        {view.suddenDeath ? (
          <>
            <span className="bm-round__label" data-testid="sudden-death-chip">
              {SUDDEN_DEATH_DISPLAY.glyph} Sudden Death
            </span>
            <b className="bm-round__n" key={round}>
              {round}
            </b>
          </>
        ) : (
          <>
            <span className="bm-round__label">Round</span>
            <b className="bm-round__n" key={round}>
              {round}
            </b>
          </>
        )}
      </div>
      {timer !== null && total > 0 && (
        <TimerRing seconds={timer} total={total} testId="turn-timer" />
      )}
      <button
        type="button"
        className={`bm-info${alert !== 'none' ? ' is-alert' : ''}`}
        data-testid="info-button"
        data-alert={alert}
        aria-label={label}
        style={cssVars({ '--chip': hazard?.color ?? evDisplay?.color ?? '#cdbdf2' })}
        onClick={onInfo}
      >
        {hazard !== null ? (
          <span className="bm-info__glyph" data-testid="hazard-indicator" aria-hidden="true">
            {hazard.glyph}
          </span>
        ) : eventActive && evDisplay ? (
          <span className="bm-info__glyph" aria-hidden="true">
            {evDisplay.glyph}
          </span>
        ) : (
          <span className="bm-info__glyph" aria-hidden="true">
            ⓘ
          </span>
        )}
        <span className="sr-only" data-testid="event-chip" data-active={eventActive}>
          {eventActive ? 'Round event active' : 'No round event'}
        </span>
      </button>
    </div>
  );
}

import { useState } from 'react';
import type { CharacterId } from '@golu/combat-engine';
import { CHARACTER_IDS, CHARACTERS } from '@golu/combat-engine';
import {
  ACTION_DISPLAY,
  ARENA_DISPLAY,
  CHARACTER_DISPLAY,
  type MatchPlayerView,
  type MatchView,
} from '@golu/shared';
import { useApp, useClient } from '../app/context';
import { myPlayer, otherPlayer } from '../state/reducer';
import { playUi } from '../lib/sfx';
import { CharacterArt } from './common/CharacterArt';
import { GameButton } from './common/GameButton';
import { Icon } from './common/Icon';
import { CHARACTER_STAT_PIPS, MAX_PIPS, STAT_LABELS } from './characterStats';

function statusText(p: MatchPlayerView | null): string {
  if (!p) return 'Waiting for the other player to join…';
  const c = p.characterId ? CHARACTER_DISPLAY[p.characterId].name : null;
  if (p.ready) return `${c ?? 'A character'} — ready!`;
  if (c) return `${c} chosen — not ready yet`;
  return 'Still choosing…';
}

export function CharacterSelect({ view }: { view: MatchView }) {
  const { audio } = useApp();
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<CharacterId | null>(null);
  const me = myPlayer(view);
  const opp = otherPlayer(view);
  if (!me) return null;

  const shown: CharacterId = focus ?? me.characterId ?? CHARACTER_IDS[0];
  const d = CHARACTER_DISPLAY[shown];
  const sig = ACTION_DISPLAY[CHARACTERS[shown].signature];
  const ult = ACTION_DISPLAY[d.ultimateId];
  const arena = ARENA_DISPLAY[view.arena.id];
  const pips = CHARACTER_STAT_PIPS[shown];

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    audio.unlock();
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <main className="scene select" data-testid="select-screen">
      <header className="select__head">
        <h1 className="select__title">Choose your wizard</h1>
        <div className="select__status">
          {[me, opp].map((p, i) => (
            <p
              key={p?.slot ?? `empty-${i}`}
              className={`pstatus${p?.ready ? ' is-ready' : ''}${i === 1 ? ' pstatus--opp' : ''}`}
              data-testid={p ? `player-status-${p.slot}` : 'player-status-empty'}
              data-ready={p?.ready ?? false}
            >
              <span className="pstatus__badge">P{p?.slot ?? (view.yourSlot === 1 ? 2 : 1)}</span>
              <span className="pstatus__text">
                <strong>
                  {p ? `${p.displayName}${p.slot === view.yourSlot ? ' (you)' : ''}` : 'Opponent'}
                </strong>
                <span>{statusText(p)}</span>
              </span>
              {p?.ready && (
                <span className="stamp" aria-hidden="true">
                  <Icon name="check" size={14} /> READY
                </span>
              )}
            </p>
          ))}
        </div>
      </header>

      <section
        className="arena-card"
        data-testid="arena-card"
        data-arena={view.arena.id}
        style={{ ['--arena' as string]: arena.color }}
        aria-label="Arena"
      >
        <span className="arena-card__glyph" aria-hidden="true">
          {arena.glyph}
        </span>
        <div className="arena-card__text">
          <h2 className="arena-card__name" data-testid="arena-name">
            {arena.name}
          </h2>
          <p className="arena-card__flavour" data-testid="arena-flavour">
            {arena.flavour}
          </p>
          <ul className="arena-card__mods" data-testid="arena-modifiers">
            {arena.modifiers.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="stage" style={{ ['--char' as string]: d.color }} aria-label="Preview">
        <div className="stage__spot" aria-hidden="true" />
        <div className="stage__art" key={shown}>
          <CharacterArt id={shown} size={190} idle />
        </div>
        <div className="stage__info" key={`${shown}-info`}>
          <h2 className="stage__name">
            <span className="ribbon ribbon--gold">
              <span className="ribbon__text">
                {d.glyph} {d.name}
              </span>
            </span>
          </h2>
          <p className="stage__role">{d.role}</p>
          <p className="stage__passive" data-testid="character-passive">
            <b>Passive, {d.passiveName}:</b> {d.passive}
          </p>
          <ul className="pips" aria-label="Display stats">
            {STAT_LABELS.map(({ key, label }) => (
              <li key={key}>
                <span className="pips__label">{label}</span>
                <span className="pips__row" aria-label={`${pips[key]} of ${MAX_PIPS}`}>
                  {Array.from({ length: MAX_PIPS }, (_, n) => (
                    <i key={n} className={n < pips[key] ? 'is-on' : ''} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <div
            className="sigcard"
            data-testid="character-ultimate"
            style={{ ['--card' as string]: ult.color }}
          >
            <span className="sigcard__glyph" aria-hidden="true">
              {ult.glyph}
            </span>
            <span className="sigcard__text">
              <b>Ultimate: {ult.name}</b>
              <span>{ult.description}</span>
            </span>
          </div>
          <div className="sigcard" style={{ ['--card' as string]: sig.color }}>
            <span className="sigcard__glyph" aria-hidden="true">
              {sig.glyph}
            </span>
            <span className="sigcard__text">
              <b>{sig.name}</b>
              <span>{sig.description}</span>
            </span>
          </div>
        </div>
      </section>

      <div className="roster" role="group" aria-label="Wizards">
        {CHARACTER_IDS.map((id) => {
          const cd = CHARACTER_DISPLAY[id];
          const selected = me.characterId === id;
          const oppPicked = opp?.characterId === id;
          return (
            <button
              key={id}
              type="button"
              className={`tile${selected ? ' is-selected' : ''}${shown === id ? ' is-focus' : ''}`}
              style={{ ['--char' as string]: cd.color }}
              data-testid={`character-card-${id}`}
              aria-pressed={selected}
              aria-label={cd.name}
              disabled={busy}
              onClick={() => {
                setFocus(id);
                playUi(audio, 'ui_pop');
                void run(() => client.selectCharacter(view.matchId, id));
              }}
            >
              <span className="tile__art">
                <CharacterArt id={id} size={62} variant="portrait" />
              </span>
              <span className="tile__name">{cd.name}</span>
              {selected && <span className="tag tag--you">P{me.slot}</span>}
              {oppPicked && (
                <span className="tag tag--opp" title={`${opp.displayName}’s pick`}>
                  P{opp.slot}
                  <span className="sr-only"> {opp.displayName}’s pick</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="select__bar">
        <div className="select__actions">
          <GameButton
            variant={me.ready ? 'success' : 'primary'}
            size="xl"
            shine={!me.ready && me.characterId !== null}
            pulse={!me.ready && me.characterId !== null}
            sfx={me.ready ? 'ui_click' : 'ui_pop'}
            data-testid="ready-toggle"
            aria-pressed={me.ready}
            disabled={busy || me.characterId === null}
            onClick={() => {
              void run(() => client.setReady(view.matchId, !me.ready));
            }}
          >
            {me.ready ? (
              <>
                <Icon name="check" size={26} /> READY! <small>(tap to cancel)</small>
              </>
            ) : me.characterId === null ? (
              'Pick a wizard first'
            ) : (
              'READY!'
            )}
          </GameButton>
          <GameButton
            variant="ghost"
            data-testid="leave-match"
            disabled={busy}
            onClick={() => {
              void run(() => client.leaveMatch(view.matchId));
            }}
          >
            Leave match
          </GameButton>
        </div>
        {me.ready && (
          <p className="select__wait" role="status">
            {opp?.ready ? 'Starting…' : 'Waiting for your opponent to be ready.'}
          </p>
        )}
      </div>
    </main>
  );
}

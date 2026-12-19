import { useState } from 'react';
import type { ActionId, CharacterId, MatchOptions } from '@golu/combat-engine';
import { CHARACTER_IDS, CHARACTERS } from '@golu/combat-engine';
import {
  ACTION_DISPLAY,
  ARENA_DISPLAY,
  CHARACTER_DISPLAY,
  HAZARD_CADENCE_TEXT,
  HAZARD_DISPLAY,
  matchOptionsLabel,
  type MatchPlayerView,
  type MatchView,
} from '@golu/shared';
import { useApp, useClient } from '../app/context';
import { myPlayer, otherPlayer } from '../state/reducer';
import { playUi } from '../lib/sfx';
import { CharacterArt } from './common/CharacterArt';
import { GameButton } from './common/GameButton';
import { Icon } from './common/Icon';
import { SpellbookPicker } from './spellbook/SpellbookPicker';
import { initialPicks, isComplete, counterText, recommendedPicks } from './spellbook/logic';
import { CHARACTER_STAT_PIPS, MAX_PIPS, STAT_LABELS } from './characterStats';

function statusText(p: MatchPlayerView | null): string {
  if (!p) return 'Waiting for the other player to join…';
  const c = p.characterId ? CHARACTER_DISPLAY[p.characterId].name : null;
  if (p.ready) return `${c ?? 'A character'} — ready!`;
  if (c) return `${c} chosen — not ready yet`;
  return 'Still choosing…';
}

/** Matches stored before rules 2.1 carry no options. */
function optionsOf(view: MatchView): MatchOptions | undefined {
  return view.options;
}

export function CharacterSelect({ view }: { view: MatchView }) {
  const { audio } = useApp();
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<CharacterId | null>(null);
  const [step, setStep] = useState<'wizard' | 'book'>('wizard');
  const [draft, setDraft] = useState<{ char: CharacterId; picks: ActionId[] } | null>(null);
  const me = myPlayer(view);
  const opp = otherPlayer(view);
  if (!me) return null;

  const shown: CharacterId = focus ?? me.characterId ?? CHARACTER_IDS[0];
  const d = CHARACTER_DISPLAY[shown];
  const sig = ACTION_DISPLAY[CHARACTERS[shown].signature];
  const ult = ACTION_DISPLAY[d.ultimateId];
  const arena = ARENA_DISPLAY[view.arena.id];
  const pips = CHARACTER_STAT_PIPS[shown];
  const hazard = Object.values(HAZARD_DISPLAY).find((h) => h.arenaId === view.arena.id) ?? null;
  const opts = optionsOf(view);
  // Spellbook picks: your draft for this wizard, else your saved loadout, else the recommended seven.
  const picks: ActionId[] =
    me.characterId === null
      ? []
      : draft?.char === me.characterId
        ? draft.picks
        : initialPicks(me.characterId, me.loadout);
  const canReady = me.characterId !== null && isComplete(picks);

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    audio.unlock();
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <main className="scene select" data-testid="select-screen" data-step={step}>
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
          {hazard !== null && (
            <p
              className="arena-card__hazard"
              data-testid="arena-hazard"
              style={{ ['--hz' as string]: hazard.color }}
            >
              <span aria-hidden="true">{hazard.glyph}</span>
              <span>
                <b>
                  {hazard.name} · {HAZARD_CADENCE_TEXT.toLowerCase()}.
                </b>{' '}
                {hazard.effect}
              </span>
            </p>
          )}
          {opts !== undefined && (
            <p className="arena-card__opts" data-testid="select-options">
              {matchOptionsLabel(opts)}
            </p>
          )}
        </div>
      </section>

      <div className="steps" role="tablist" aria-label="Setup steps">
        <button
          type="button"
          role="tab"
          aria-selected={step === 'wizard'}
          className={`steps__tab${step === 'wizard' ? ' is-on' : ''}`}
          data-testid="step-wizard"
          onClick={() => {
            setStep('wizard');
          }}
        >
          1. Wizard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={step === 'book'}
          className={`steps__tab${step === 'book' ? ' is-on' : ''}`}
          data-testid="step-spellbook"
          disabled={me.characterId === null}
          onClick={() => {
            setStep('book');
          }}
        >
          2. Spellbook{me.characterId !== null && ` ${counterText(picks)}`}
        </button>
      </div>

      {step === 'book' && me.characterId !== null && (
        <>
          {hazard !== null && (
            <p className="hazardchip" style={{ ['--hz' as string]: hazard.color }}>
              <span aria-hidden="true">{hazard.glyph}</span> {hazard.name}: {hazard.effect}
            </p>
          )}
          <SpellbookPicker
            character={me.characterId}
            picks={picks}
            frozen={me.ready}
            onChange={(next) => {
              setDraft({ char: me.characterId ?? shown, picks: next });
            }}
            onRecommended={() => {
              if (me.characterId === null) return;
              playUi(audio, 'ui_pop');
              setDraft({ char: me.characterId, picks: recommendedPicks(me.characterId) });
            }}
          />
        </>
      )}

      <section
        hidden={step !== 'wizard'}
        className="stage"
        style={{ ['--char' as string]: d.color }}
        aria-label="Preview"
      >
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

      <div className="roster" role="group" aria-label="Wizards" hidden={step !== 'wizard'}>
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
            disabled={busy || (!me.ready && !canReady)}
            onClick={() => {
              void run(() =>
                me.ready
                  ? client.setReady(view.matchId, false)
                  : client.setReady(view.matchId, true, picks),
              );
            }}
          >
            {me.ready ? (
              <>
                <Icon name="check" size={26} /> READY! <small>(tap to cancel)</small>
              </>
            ) : me.characterId === null ? (
              'Pick a wizard first'
            ) : !canReady ? (
              `Pick ${counterText(picks)} spells`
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

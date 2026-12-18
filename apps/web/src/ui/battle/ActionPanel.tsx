import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ACTION_CATEGORIES,
  PREDICTION,
  type ActionCategory,
  type ActionGroup,
  type ActionId,
} from '@golu/combat-engine';
import { CATEGORY_DISPLAY, type MatchView } from '@golu/shared';
import { useApp, useClient } from '../../app/context';
import { myPlayer } from '../../state/reducer';
import { playCue } from './cues';
import { cssVars } from './cssVars';
import { Sigil } from './Sigil';
import { buildActionGroups, GROUP_TABS, type ActionEntry } from './actions';

/** Compact chip labels for short landscape phones (the full name stays in aria-label/name). */
const GUESS_SHORT = { attack: 'Atk', defence: 'Def', utility: 'Util', ultimate: 'Ult' } as const;

function isTypingTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' ||
      t.tagName === 'BUTTON' ||
      t.isContentEditable ||
      t.closest('[role="dialog"]') !== null)
  );
}

/** Dark clockwise sweep: the fraction of the cooldown still remaining. */
function sweepDegrees(entry: ActionEntry): number {
  if (entry.cooldownLeft === null) return 0;
  const total = Math.max(entry.cooldownTotal, entry.cooldownLeft, 1);
  return Math.round((entry.cooldownLeft / total) * 360);
}

function Card({
  entry,
  shortcut,
  selected,
  locked,
  enabled,
  have,
  onTap,
}: {
  entry: ActionEntry;
  have: number;
  shortcut: number;
  selected: boolean;
  locked: boolean;
  enabled: boolean;
  onTap: (entry: ActionEntry) => void;
}) {
  const short = !entry.available && have < entry.costValue;
  const progress =
    entry.costValue > 0 ? Math.min(100, Math.round((have / entry.costValue) * 100)) : 0;
  const showPhrase = entry.phrase !== null && entry.phrase !== entry.name;
  return (
    <button
      type="button"
      className={`spell spell--${entry.element} spell--${entry.group}${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}${enabled ? '' : ' is-disabled'}${entry.available ? '' : ' is-unavailable'}`}
      style={cssVars({ '--card': entry.color, '--sweep': `${sweepDegrees(entry)}deg` })}
      data-testid={`action-${entry.actionId}`}
      data-available={entry.available}
      aria-disabled={!enabled}
      aria-pressed={selected || locked}
      onClick={(e) => {
        const el = e.currentTarget;
        onTap(entry);
        if (typeof el.scrollIntoView === 'function')
          el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      }}
    >
      {entry.isBluff && (
        <span className="spell__ribbon" data-testid={`bluff-${entry.actionId}`}>
          BLUFF
        </span>
      )}
      <span className="spell__frame">
        <span className="spell__art">
          <Sigil element={entry.element} actionId={entry.actionId} color={entry.color} />
          <span className="spell__glyph" aria-hidden="true">
            {entry.glyph}
          </span>
        </span>
        <span className="spell__name">{entry.name}</span>
        {showPhrase && <span className="spell__phrase">“{entry.phrase}”</span>}
        {entry.keepsCharge && (
          <span className="spell__note" data-testid={`keeps-charge-${entry.actionId}`}>
            needs 100, does not spend it
          </span>
        )}
      </span>
      <span
        className={`spell__gem${entry.isUltimateCost ? ' spell__gem--ult' : ''}${short ? ' has-ring' : ''}`}
        style={cssVars({ '--p': `${progress}%` })}
      >
        <b>{entry.costValue}</b>
        <span className="sr-only">{entry.isUltimateCost ? ' charge' : ' mana'}</span>
      </span>
      {shortcut <= 9 && (
        <kbd className="spell__key" aria-hidden="true">
          {shortcut}
        </kbd>
      )}
      {entry.cooldownLeft !== null && (
        <span className="spell__cd" aria-hidden="true">
          <b>{entry.cooldownLeft}</b>
        </span>
      )}
      {!entry.available && (
        <span className="spell__lock" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M7 11V8a5 5 0 0 1 10 0v3h1.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zm2.2 0h5.6V8a2.8 2.8 0 0 0-5.6 0z" />
          </svg>
          {short && (
            <b className="spell__chip">
              {have}/{entry.costValue}
            </b>
          )}
        </span>
      )}
      {entry.disabledReason !== null && (
        <span className="spell__reason" data-testid={`reason-${entry.actionId}`}>
          {entry.disabledReason}
        </span>
      )}
      {locked && (
        <span className="spell__stamp" aria-hidden="true">
          LOCKED
        </span>
      )}
    </button>
  );
}

export function ActionPanel({
  view,
  onLocked,
  tools,
}: {
  view: MatchView;
  onLocked?: (entry: ActionEntry) => void;
  tools?: ReactNode;
}) {
  const { audio, reducedMotion, dispatch } = useApp();
  const client = useClient();
  const groups = useMemo(() => buildActionGroups(view), [view]);
  // Selection and error belong to one (match, round, lock) context; a new context clears them.
  const contextKey = `${view.matchId}:${view.round}:${view.yourLockedAction ?? '-'}`;
  const [selection, setSelection] = useState<{ key: string; action: ActionId } | null>(null);
  const [peek, setPeek] = useState<{ key: string; action: ActionId } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [guessState, setGuessState] = useState<{ key: string; category: ActionCategory } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<ActionGroup | null>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const sections = useRef(new Map<ActionGroup, HTMLElement>());
  const selected = selection?.key === contextKey ? selection.action : null;
  const peeked = peek?.key === contextKey ? peek.action : null;
  const error = failure?.key === contextKey ? failure.message : null;
  const roundKey = `${view.matchId}:${view.round}`;
  const guess = guessState?.key === roundKey ? guessState.category : null;

  const me = myPlayer(view);
  const locked = view.yourLockedAction;
  const planning = view.phase === 'planning' && view.status === 'active';
  const canChoose = planning && locked === null && !busy;

  const flat = useMemo(() => groups.flatMap((g) => g.entries), [groups]);
  const selectedEntry = flat.find((e) => e.actionId === selected) ?? null;
  const selectionValid = selectedEntry?.available === true;
  const focusEntry =
    selectedEntry ??
    flat.find((e) => e.actionId === peeked) ??
    flat.find((e) => e.actionId === locked) ??
    null;
  const activeTab = tab !== null && groups.some((g) => g.group === tab) ? tab : groups[0]?.group;

  const select = (entry: ActionEntry): void => {
    audio.unlock();
    if (!canChoose || !entry.available) {
      // Not playable: still explain the card (no hover needed), but never select it.
      setPeek({ key: contextKey, action: entry.actionId });
      playCue(audio, 'ui_click');
      return;
    }
    playCue(audio, 'card_select');
    setSelection({ key: contextKey, action: entry.actionId });
    setPeek(null);
    setFailure(null);
  };

  // Prediction rules: ready from `predictionReadyOnRound`, +1 mana on top of the card's cost.
  const readyOn = me?.combat?.predictionReadyOnRound ?? 1;
  const mana = me?.combat?.mana ?? 0;
  const baseMana = selectedEntry?.manaCost ?? 0;
  let predictionReason: string | null = null;
  if (readyOn > view.round) predictionReason = `Guessing is locked until round ${readyOn}`;
  else if (mana < baseMana + PREDICTION.surcharge)
    predictionReason = `Needs ${baseMana + PREDICTION.surcharge} mana for a guess (you have ${mana})`;
  const predictionOk = predictionReason === null;
  const prediction = predictionOk ? guess : null;
  const totalMana = baseMana + (prediction !== null ? PREDICTION.surcharge : 0);

  const lockIn = async (): Promise<void> => {
    if (!canChoose || !selectedEntry || !selectionValid) return;
    audio.unlock();
    setBusy(true);
    setFailure(null);
    const res = await client.submitAction(view, selectedEntry.actionId, prediction);
    setBusy(false);
    if (res.ok) {
      playCue(audio, 'card_lock');
      onLocked?.(selectedEntry);
    } else {
      setFailure({
        key: contextKey,
        message:
          res.error.reason === 'prediction_unavailable'
            ? 'Guessing is not available right now. Lock in without a guess.'
            : res.error.message,
      });
    }
  };

  const horizontal = (tray: HTMLElement): boolean => {
    const dir = getComputedStyle(tray).flexDirection;
    return !dir.startsWith('column');
  };

  const onTrayScroll = (): void => {
    const tray = trayRef.current;
    if (!tray) return;
    const tr = tray.getBoundingClientRect();
    const h = horizontal(tray);
    const atEnd = h
      ? tray.scrollLeft + tray.clientWidth >= tray.scrollWidth - 2
      : tray.scrollTop + tray.clientHeight >= tray.scrollHeight - 2;
    let current = groups[0]?.group ?? null;
    for (const g of groups) {
      const el = sections.current.get(g.group);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if ((h ? r.left - tr.left : r.top - tr.top) <= 28) current = g.group;
    }
    const last = groups[groups.length - 1]?.group ?? null;
    const scrollable = h
      ? tray.scrollWidth > tray.clientWidth
      : tray.scrollHeight > tray.clientHeight;
    setTab(atEnd && scrollable && tray.scrollLeft + tray.scrollTop > 0 ? last : current);
  };

  const gotoGroup = (group: ActionGroup): void => {
    playCue(audio, 'ui_click');
    audio.unlock();
    setTab(group);
    const tray = trayRef.current;
    const el = sections.current.get(group);
    if (!tray || !el || typeof tray.scrollTo !== 'function') return;
    const tr = tray.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const behavior = reducedMotion ? 'auto' : 'smooth';
    if (horizontal(tray))
      tray.scrollTo({ left: tray.scrollLeft + r.left - tr.left - 10, behavior });
    else tray.scrollTo({ top: tray.scrollTop + r.top - tr.top - 6, behavior });
  };

  // Optional keyboard enhancement: 1-9 selects, Enter locks in. Touch and mouse never need it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') {
        if (canChoose && selected && selectionValid) {
          e.preventDefault();
          void lockIn();
        }
        return;
      }
      const idx = Number.parseInt(e.key, 10);
      if (!Number.isNaN(idx) && idx >= 1 && idx <= 9) {
        const entry = flat[idx - 1];
        if (entry) select(entry);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  if (!me) return null;
  const finished = view.phase === 'finished';
  const lockName = busy
    ? 'LOCKING…'
    : locked
      ? 'LOCKED IN'
      : selectedEntry
        ? 'LOCK IN!'
        : 'PICK A CARD';
  const lockedName = locked ? (flat.find((e) => e.actionId === locked)?.name ?? null) : null;
  const lockedGuess = view.yourLockedPrediction;
  const costText =
    selectedEntry === null
      ? ''
      : selectedEntry.isUltimateCost
        ? ` · ${selectedEntry.costValue} charge${selectedEntry.keepsCharge ? ` + ${totalMana} mana` : ''}`
        : ` · ${totalMana} mana`;
  const lockSub = locked
    ? lockedName !== null && lockedGuess !== null
      ? `${lockedName} · guess ${CATEGORY_DISPLAY[lockedGuess].name}`
      : lockedName
    : selectedEntry
      ? `${selectedEntry.name}${costText}`
      : null;

  return (
    <div className="bt-dock" data-testid="action-panel">
      {tools !== undefined && <div className="bt-dock__tools">{tools}</div>}
      <div
        className={`bt-dock__desc${focusEntry ? ' has-card' : ''}${expanded ? ' is-expanded' : ''}`}
        style={cssVars({ '--card': focusEntry?.color ?? '#8f5bff' })}
        aria-live="polite"
        onClick={() => {
          setExpanded((x) => !x);
        }}
      >
        {focusEntry ? (
          <>
            <div className="bt-dock__desc-head">
              <strong className="bt-dock__desc-name">{focusEntry.name}</strong>
              <span className="bt-dock__desc-cost">{focusEntry.costLabel}</span>
            </div>
            <p className="bt-dock__desc-text">{focusEntry.description}</p>
            {focusEntry.disabledReason !== null && (
              <p className="bt-dock__reason">{focusEntry.disabledReason}</p>
            )}
          </>
        ) : (
          <p className="bt-dock__hint">
            {finished
              ? 'Match over. See how it ended!'
              : locked
                ? 'Waiting for your opponent…'
                : 'Tap a card to see what it does'}
          </p>
        )}
      </div>

      <div className="bt-dock__tabs" role="group" aria-label="Card categories">
        {groups.map((g) => (
          <button
            key={g.group}
            type="button"
            className={`bt-dock__tab${activeTab === g.group ? ' is-active' : ''}`}
            aria-pressed={activeTab === g.group}
            onClick={() => {
              gotoGroup(g.group);
            }}
          >
            {GROUP_TABS[g.group]}
          </button>
        ))}
      </div>

      <div className="bt-dock__tray" ref={trayRef} onScroll={onTrayScroll}>
        {groups.map((g) => (
          <section
            key={g.group}
            className={`bt-dock__group bt-dock__group--${g.group}`}
            aria-label={g.title}
            ref={(el) => {
              if (el) sections.current.set(g.group, el);
              else sections.current.delete(g.group);
            }}
          >
            <h3 className="bt-dock__group-title">{g.title}</h3>
            <div className="bt-dock__cards">
              {g.entries.map((entry) => (
                <Card
                  key={entry.actionId}
                  entry={entry}
                  shortcut={flat.indexOf(entry) + 1}
                  selected={selected === entry.actionId}
                  locked={locked === entry.actionId}
                  enabled={canChoose && entry.available}
                  have={
                    entry.isUltimateCost ? (me.combat?.ultimateCharge ?? 0) : (me.combat?.mana ?? 0)
                  }
                  onTap={select}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {!finished && (
        <div
          className="bt-guess"
          data-testid="prediction-picker"
          data-ready={predictionOk}
          role="group"
          aria-label="Optional guess of the opponent's move"
        >
          {locked !== null ? (
            <p className="bt-guess__line" data-testid="prediction-status">
              {lockedGuess !== null
                ? `Your guess: ${CATEGORY_DISPLAY[lockedGuess].name} (hidden until the round resolves)`
                : 'No guess this round'}
            </p>
          ) : (
            <>
              <p className="bt-guess__line" data-testid="prediction-status">
                <b>Guess their move?</b>{' '}
                {readyOn > view.round
                  ? `Locked until round ${readyOn}`
                  : `+${PREDICTION.surcharge} mana. Right: +${PREDICTION.manaReward} mana, +${PREDICTION.chargeReward} charge. Wrong: no guess next round.`}
              </p>
              <div className="bt-guess__chips">
                {ACTION_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`bt-guess__chip${prediction === c ? ' is-on' : ''}`}
                    data-testid={`prediction-${c}`}
                    aria-pressed={prediction === c}
                    aria-label={`Guess ${CATEGORY_DISPLAY[c].name}`}
                    aria-disabled={!predictionOk || !canChoose}
                    style={cssVars({ '--card': CATEGORY_DISPLAY[c].color })}
                    onClick={() => {
                      if (!predictionOk || !canChoose) return;
                      audio.unlock();
                      playCue(audio, 'ui_click');
                      setGuessState({ key: roundKey, category: c });
                    }}
                  >
                    <span className="bt-guess__glyph" aria-hidden="true">
                      {CATEGORY_DISPLAY[c].glyph}
                    </span>{' '}
                    <span className="bt-guess__name">{CATEGORY_DISPLAY[c].name}</span>
                    <span className="bt-guess__short" aria-hidden="true">
                      {GUESS_SHORT[c]}
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  className={`bt-guess__chip${prediction === null ? ' is-on' : ''}`}
                  data-testid="prediction-none"
                  aria-label="No guess"
                  aria-pressed={prediction === null}
                  onClick={() => {
                    playCue(audio, 'ui_click');
                    setGuessState(null);
                  }}
                >
                  <span className="bt-guess__name">No guess</span>
                  <span className="bt-guess__short" aria-hidden="true">
                    None
                  </span>
                </button>
              </div>
              {predictionReason !== null && (
                <p className="bt-guess__reason" data-testid="prediction-reason">
                  {predictionReason}
                </p>
              )}
            </>
          )}
        </div>
      )}

      <div className="bt-dock__lockbar">
        {error !== null && (
          <p className="bt-dock__error" role="alert" data-testid="action-error">
            {error}
          </p>
        )}
        {finished ? (
          <button
            type="button"
            className="bt-lockin is-ready"
            data-testid="see-results"
            onClick={() => {
              playCue(audio, 'ui_click');
              dispatch({ type: 'animation/done' });
            }}
          >
            <span className="bt-lockin__main">SEE RESULTS</span>
          </button>
        ) : (
          <button
            type="button"
            className={`bt-lockin${locked ? ' is-done' : ''}${selectionValid && canChoose ? ' is-ready' : ''}${!locked && !selectedEntry ? ' is-idle' : ''}`}
            data-testid="lock-in"
            aria-disabled={!canChoose || !selectionValid}
            onClick={() => {
              void lockIn();
            }}
          >
            <span className="bt-lockin__main">{lockName}</span>
            {lockSub !== null && <span className="bt-lockin__sub">{lockSub}</span>}
          </button>
        )}
      </div>
    </div>
  );
}

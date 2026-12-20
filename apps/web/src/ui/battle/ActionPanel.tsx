import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ActionCategory, ActionId, AttackPreview } from '@golu/combat-engine';
import type { MatchView } from '@golu/shared';
import { useApp, useClient } from '../../app/context';
import { myPlayer } from '../../state/reducer';
import { playCue } from './cues';
import { cssVars } from './cssVars';
import { Sigil } from './Sigil';
import { GuessModal } from './GuessModal';
import { buildActionGroups, type ActionEntry } from './actions';
import { previewAria, previewBadges, previewsForHand } from './preview';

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
  preview,
  onTap,
}: {
  entry: ActionEntry;
  /** Live effective damage for attack cards (null for everything else). */
  preview: AttackPreview | null;
  have: number;
  shortcut: number;
  selected: boolean;
  locked: boolean;
  enabled: boolean;
  onTap: (entry: ActionEntry) => void;
}) {
  const short = !entry.available && have < entry.costValue;
  const badge = preview ? (previewBadges(preview)[0] ?? null) : null;
  return (
    <button
      type="button"
      className={`bm-card spell--${entry.element}${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}${enabled ? '' : ' is-disabled'}${entry.available ? '' : ' is-unavailable'}`}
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
        <span className="bm-card__ribbon" data-testid={`bluff-${entry.actionId}`}>
          BLUFF
        </span>
      )}
      <span className="bm-card__art">
        <Sigil element={entry.element} actionId={entry.actionId} color={entry.color} />
        <span className="bm-card__glyph" aria-hidden="true">
          {entry.glyph}
        </span>
      </span>
      {preview && (
        <span
          className={`bm-card__dmg${badge ? ` is-${badge.kind}` : ''}`}
          data-testid={`preview-dmg-${entry.actionId}`}
          data-damage={preview.damage}
          aria-hidden="true"
        >
          {preview.damage}
        </span>
      )}
      {badge && (
        <span
          className={`bm-card__boost bm-card__boost--${badge.kind}`}
          data-testid={`preview-badge-${entry.actionId}`}
          aria-hidden="true"
        >
          {badge.text}
        </span>
      )}
      {preview && (
        <span className="sr-only" data-testid={`preview-text-${entry.actionId}`}>
          {previewAria(preview)}
        </span>
      )}
      <span className="bm-card__name">{entry.name}</span>
      <span className="sr-only">
        {entry.phrase !== null && entry.phrase !== entry.name ? `“${entry.phrase}”` : ''}
      </span>
      {entry.keepsCharge && (
        <span className="sr-only" data-testid={`keeps-charge-${entry.actionId}`}>
          needs 100, does not spend it
        </span>
      )}
      <span
        className={`bm-card__gem${entry.isUltimateCost ? ' is-ult' : ''}${short ? ' is-short' : ''}`}
      >
        <b>{entry.costValue}</b>
        <span className="sr-only">{entry.isUltimateCost ? ' charge' : ' mana'}</span>
      </span>
      {shortcut <= 9 && (
        <kbd className="bm-card__key" aria-hidden="true">
          {shortcut}
        </kbd>
      )}
      {entry.cooldownLeft !== null && (
        <span className="bm-card__cd" aria-hidden="true">
          <b>{entry.cooldownLeft}</b>
        </span>
      )}
      {!entry.available && (
        <span className="bm-card__lock" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M7 11V8a5 5 0 0 1 10 0v3h1.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zm2.2 0h5.6V8a2.8 2.8 0 0 0-5.6 0z" />
          </svg>
          {short && (
            <b className="bm-card__chip">
              {have}/{entry.costValue}
            </b>
          )}
        </span>
      )}
      {entry.disabledReason !== null && (
        <span className="sr-only" data-testid={`reason-${entry.actionId}`}>
          {entry.disabledReason}
        </span>
      )}
      {locked && (
        <span className="bm-card__stamp" aria-hidden="true">
          LOCKED
        </span>
      )}
    </button>
  );
}

/**
 * The card drawer: one row of cards (your spellbook, signature, ultimate and Banka Yadav), a
 * description that opens when a card is raised, and the Lock In button with its cost. Pressing
 * Lock In opens the guess window when a guess is possible; the action is only sent after that
 * choice (or at once, with a toast, when no guess can be offered).
 */
export function ActionPanel({
  view,
  collapsed = false,
}: {
  view: MatchView;
  /** Slid away (locked or watching): kept mounted but inert. */
  collapsed?: boolean;
}) {
  const { audio, dispatch } = useApp();
  const client = useClient();
  const groups = useMemo(() => buildActionGroups(view), [view]);
  // Selection and error belong to one (match, round, lock) context; a new context clears them.
  const contextKey = `${view.matchId}:${view.round}:${view.yourLockedAction ?? '-'}`;
  const [selection, setSelection] = useState<{ key: string; action: ActionId } | null>(null);
  const [peek, setPeek] = useState<{ key: string; action: ActionId } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [guessing, setGuessing] = useState<{ key: string; action: ActionId } | null>(null);
  const [busy, setBusy] = useState(false);
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const selected = selection?.key === contextKey ? selection.action : null;
  const peeked = peek?.key === contextKey ? peek.action : null;
  const error = failure?.key === contextKey ? failure.message : null;

  const me = myPlayer(view);
  const locked = view.yourLockedAction;
  const planning = view.phase === 'planning' && view.status === 'active';
  const canChoose = planning && locked === null && !busy;

  const flat = useMemo(() => groups.flatMap((g) => g.entries), [groups]);
  // Live damage for attack cards, from the public state (opponent statuses, arena, event, passives).
  const previews = useMemo(
    () =>
      previewsForHand(
        view,
        flat.map((e) => e.actionId),
      ),
    [view, flat],
  );
  const selectedEntry = flat.find((e) => e.actionId === selected) ?? null;
  const selectionValid = selectedEntry?.available === true;
  const guessEntry =
    guessing?.key === contextKey
      ? (flat.find((e) => e.actionId === guessing.action) ?? null)
      : null;
  const focusEntry =
    selectedEntry ??
    flat.find((e) => e.actionId === peeked) ??
    flat.find((e) => e.actionId === locked) ??
    null;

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

  /** The only place an action is sent. */
  const submit = async (entry: ActionEntry, prediction: ActionCategory | null): Promise<void> => {
    setBusy(true);
    setFailure(null);
    const res = await client.submitAction(view, entry.actionId, prediction);
    setBusy(false);
    setGuessing(null);
    if (res.ok) {
      playCue(audio, 'card_lock');
    } else {
      setFailure({
        key: contextKey,
        message:
          res.error.reason === 'prediction_unavailable'
            ? 'That guess could not be sent. Try again, or lock in without a guess.'
            : res.error.message,
      });
    }
  };

  const lockIn = (): void => {
    if (!canChoose || !selectedEntry || !selectionValid || guessEntry !== null) return;
    audio.unlock();
    // Free Read: the guess window always opens (no cost, no lockout).
    playCue(audio, 'ui_click');
    setGuessing({ key: contextKey, action: selectedEntry.actionId });
  };

  // Optional keyboard enhancement: 1-9 selects, Enter locks in. Touch and mouse never need it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (collapsed || guessEntry !== null) return;
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') {
        if (canChoose && selected && selectionValid) {
          e.preventDefault();
          lockIn();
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
  const costText =
    selectedEntry === null
      ? ''
      : selectedEntry.isUltimateCost
        ? ` · ${selectedEntry.costValue} charge${selectedEntry.keepsCharge ? ` + ${selectedEntry.manaCost} mana` : ''}`
        : ` · ${selectedEntry.manaCost} mana`;
  const lockSub = locked
    ? (flat.find((e) => e.actionId === locked)?.name ?? null)
    : selectedEntry
      ? `${selectedEntry.name}${costText}`
      : null;

  return (
    <div
      className={`bm-drawer${collapsed ? ' is-collapsed' : ''}`}
      data-testid="action-panel"
      ref={setRootEl}
      inert={collapsed}
    >
      <div
        className={`bm-drawer__desc${focusEntry ? ' has-card' : ''}`}
        style={cssVars({ '--card': focusEntry?.color ?? '#8f5bff' })}
        aria-live="polite"
      >
        {focusEntry ? (
          <>
            <div className="bm-drawer__desc-head">
              <strong className="bm-drawer__desc-name">{focusEntry.name}</strong>
              <span className="bm-drawer__desc-cost">{focusEntry.costLabel}</span>
            </div>
            {focusEntry.phrase !== null && focusEntry.phrase !== focusEntry.name && (
              <p className="bm-drawer__desc-phrase">“{focusEntry.phrase}”</p>
            )}
            <p className="bm-drawer__desc-text">{focusEntry.description}</p>
            {previews[focusEntry.actionId] && (
              <p className="bm-drawer__preview" data-testid="preview-detail">
                <b>{previews[focusEntry.actionId]?.damage}</b> damage now
                {previewBadges(previews[focusEntry.actionId] as AttackPreview).map((b) => (
                  <span key={b.kind} className={`bm-drawer__tag bm-drawer__tag--${b.kind}`}>
                    {b.label}
                  </span>
                ))}
              </p>
            )}
            {focusEntry.disabledReason !== null && (
              <p className="bm-drawer__reason">{focusEntry.disabledReason}</p>
            )}
          </>
        ) : (
          <p className="bm-drawer__hint">
            {finished ? 'Match over. See how it ended!' : 'Tap a card to see what it does'}
          </p>
        )}
      </div>

      <div className="bm-row" role="group" aria-label="Your cards">
        {groups.map((g, gi) => (
          <div
            key={g.group}
            className={`bm-row__group bm-row__group--${g.group}${gi > 0 ? ' has-divider' : ''}`}
            role="group"
            aria-label={g.title}
          >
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
                preview={previews[entry.actionId] ?? null}
                onTap={select}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="bm-drawer__lockbar">
        {error !== null && (
          <p className="bm-drawer__error" role="alert" data-testid="action-error">
            {error}
          </p>
        )}
        {finished ? (
          <button
            type="button"
            className="bt-lockin is-ready bm-lockin"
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
            className={`bt-lockin bm-lockin${locked ? ' is-done' : ''}${selectionValid && canChoose ? ' is-ready' : ''}${!locked && !selectedEntry ? ' is-idle' : ''}`}
            data-testid="lock-in"
            aria-disabled={!canChoose || !selectionValid}
            onClick={lockIn}
          >
            <span className="bt-lockin__main">{lockName}</span>
            {lockSub !== null && <span className="bt-lockin__sub">{lockSub}</span>}
          </button>
        )}
      </div>

      {guessEntry !== null &&
        createPortal(
          <GuessModal
            actionName={guessEntry.name}
            busy={busy}
            onPick={(category) => {
              void submit(guessEntry, category);
            }}
            onBack={() => {
              setGuessing(null);
            }}
          />,
          rootEl?.closest('.bm') ?? document.body,
        )}
    </div>
  );
}

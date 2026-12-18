import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { RoundResolutionView } from '@golu/shared';
import { useApp } from '../../app/context';
import { playCue } from './cues';
import { formatEvent, type PlayerNames } from './formatEvent';

/**
 * "Battle Log" drawer: a round scroll button plus a bottom sheet. The log content is always in the
 * DOM (closed = slid out of view and inert) so it stays readable by tests and screen-reader tools.
 */
export function CombatLog({ log, names }: { log: RoundResolutionView[]; names: PlayerNames }) {
  const { audio } = useApp();
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const drawerId = useId();
  const rounds = useMemo(
    () =>
      log.map((r) => ({
        round: r.round,
        lines: r.events.map((e) => formatEvent(e, names)).filter((l) => details || !l.minor),
      })),
    [log, names, details],
  );
  const latest = log.length;
  useEffect(() => {
    const el = endRef.current;
    if (open && el && typeof el.scrollIntoView === 'function')
      el.scrollIntoView({ block: 'nearest' });
  }, [latest, open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        className={`bt-tool bt-tool--log${open ? ' is-open' : ''}`}
        aria-label={open ? 'Close battle log' : 'Open battle log'}
        aria-expanded={open}
        aria-controls={drawerId}
        onClick={() => {
          audio.unlock();
          playCue(audio, 'ui_click');
          setOpen((o) => !o);
        }}
      >
        <span aria-hidden="true">📜</span>
        {latest > 0 && (
          <span className="bt-tool__count" aria-hidden="true">
            {latest}
          </span>
        )}
      </button>
      {open && (
        <div
          className="bt-drawer-backdrop"
          onClick={() => {
            setOpen(false);
          }}
        />
      )}
      <section
        id={drawerId}
        className={`bt-drawer${open ? ' is-open' : ''}`}
        aria-label="Battle log"
        inert={!open}
      >
        <header className="bt-drawer__head">
          <h2 className="bt-drawer__title">Battle Log</h2>
          <label className="bt-drawer__check">
            <input
              type="checkbox"
              checked={details}
              onChange={(e) => {
                setDetails(e.target.checked);
              }}
              data-testid="log-details"
            />
            <span>Details</span>
          </label>
          <button
            type="button"
            className="bt-sheet__close"
            aria-label="Close battle log"
            onClick={() => {
              setOpen(false);
            }}
          >
            ✕
          </button>
        </header>
        <div className="bt-drawer__body" data-testid="combat-log" role="log" aria-live="polite">
          {rounds.length === 0 && (
            <p className="bt-drawer__empty">Nothing has happened yet. Pick a card!</p>
          )}
          {rounds.map((r) => (
            <div key={r.round} className="log-round" data-testid={`log-round-${r.round}`}>
              <h3 className="log-round__title">Round {r.round}</h3>
              <ul>
                {r.lines.map((l, i) => (
                  <li key={i} className={`log-line log-line--${l.tone}`} data-testid="log-entry">
                    {l.text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      </section>
    </>
  );
}

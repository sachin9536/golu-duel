import { useEffect, useState } from 'react';
import { MANUAL_PHRASE_IDS, PHRASE_BY_ID, type MatchView } from '@golu/shared';
import { useApp, useClient } from '../../app/context';
import { playCue } from './cues';
import { useTaunts } from './useTaunts';

export function TauntMenu({ view }: { view: MatchView }) {
  const { api, dispatch, audio } = useApp();
  const client = useClient();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const { taunts, loading, error } = useTaunts(api, open);
  const used = view.yourTauntUsed;
  const canTaunt = view.status === 'active' && view.phase === 'planning' && !used && !sending;

  const menuOpen = open && canTaunt;
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const phrases = MANUAL_PHRASE_IDS.flatMap((id) => {
    const p = PHRASE_BY_ID.get(id);
    return p ? [{ id: p.id, text: p.text }] : [];
  });
  const custom = taunts.filter((t) => t.enabled);

  const send = async (
    taunt: { kind: 'phrase'; phraseId: string } | { kind: 'custom'; tauntId: string },
    text: string,
  ): Promise<void> => {
    if (!canTaunt) return;
    setSending(true);
    const res = await client.sendTaunt(view, taunt);
    setSending(false);
    if (res.ok) {
      playCue(audio, 'ui_pop');
      // Show it locally right away; a later broadcast of the same taunt is de-duplicated.
      dispatch({
        type: 'taunt/received',
        taunt: {
          matchId: view.matchId,
          round: view.round,
          fromSlot: view.yourSlot,
          text,
          phraseId: taunt.kind === 'phrase' ? taunt.phraseId : null,
          animationId: null,
          audioAssetId: null,
        },
      });
      dispatch({ type: 'match/state', view: { ...view, yourTauntUsed: true } });
      setOpen(false);
    }
  };

  return (
    <div className="taunt">
      <button
        type="button"
        className={`bt-tool bt-tool--taunt${used ? ' is-used' : ''}${menuOpen ? ' is-open' : ''}`}
        data-testid="taunt-button"
        aria-label={used ? 'Taunt sent this round' : 'Taunt'}
        aria-expanded={open}
        aria-controls="taunt-menu"
        aria-disabled={!canTaunt}
        onClick={() => {
          audio.unlock();
          playCue(audio, 'ui_click');
          if (canTaunt) setOpen((o) => !o);
        }}
      >
        <span aria-hidden="true">{used ? '✔' : '💬'}</span>
      </button>
      {menuOpen && (
        <div
          className="bt-sheet-backdrop"
          onClick={() => {
            setOpen(false);
          }}
        >
          <div
            className="bt-sheet"
            id="taunt-menu"
            data-testid="taunt-menu"
            role="menu"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className="bt-sheet__head">
              <h2 className="bt-sheet__title">Taunt!</h2>
              <button
                type="button"
                className="bt-sheet__close"
                aria-label="Close taunts"
                onClick={() => {
                  setOpen(false);
                }}
              >
                ✕
              </button>
            </div>
            <p className="bt-sheet__note">
              One taunt per round. Taunts are just for fun and never change combat.
            </p>
            <ul className="bt-sheet__list">
              {phrases.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    role="menuitem"
                    className="bt-sticker"
                    data-testid={`taunt-option-${p.id}`}
                    onClick={() => {
                      void send({ kind: 'phrase', phraseId: p.id }, p.text);
                    }}
                  >
                    {p.text}
                  </button>
                </li>
              ))}
              {custom.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    role="menuitem"
                    className="bt-sticker bt-sticker--custom"
                    data-testid={`taunt-option-custom-${t.id}`}
                    onClick={() => {
                      void send({ kind: 'custom', tauntId: t.id }, t.text);
                    }}
                  >
                    {t.text}
                  </button>
                </li>
              ))}
            </ul>
            {loading && <p className="bt-sheet__note">Loading your custom taunts…</p>}
            {error !== null && (
              <p className="bt-sheet__note">Custom taunts are unavailable right now.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

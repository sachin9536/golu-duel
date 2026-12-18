import { useState } from 'react';
import {
  CUSTOM_TAUNT_MAX_COUNT,
  CUSTOM_TAUNT_MAX_LENGTH,
  CreateTauntSchema,
  type CustomTaunt,
} from '@golu/shared';
import { useApp } from '../../app/context';
import { Frame } from '../common/Frame';
import { GameButton } from '../common/GameButton';
import { useTaunts } from '../battle/useTaunts';

/** Mirrors the server's CreateTauntSchema so players see the same messages before submitting. */
export function validateTauntText(text: string): string | null {
  const parsed = CreateTauntSchema.safeParse({ text });
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Invalid taunt');
}

export function TauntManager() {
  const { api } = useApp();
  const { taunts, loading, error: loadError, reload } = useTaunts(api);
  const [newText, setNewText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<CustomTaunt[] | null>(null);
  const list = local ?? taunts;

  const apply = (next: CustomTaunt[]): void => {
    setLocal(next);
  };

  const add = async (): Promise<void> => {
    const msg = validateTauntText(newText);
    if (msg) {
      setError(msg);
      return;
    }
    if (list.length >= CUSTOM_TAUNT_MAX_COUNT) {
      setError(`You can keep at most ${CUSTOM_TAUNT_MAX_COUNT} taunts`);
      return;
    }
    setBusy(true);
    const r = await api.createTaunt(newText.trim());
    setBusy(false);
    if (r.ok) {
      apply([...list, r.data]);
      setNewText('');
      setError(null);
    } else setError(r.message);
  };

  const saveEdit = async (t: CustomTaunt): Promise<void> => {
    const msg = validateTauntText(editText);
    if (msg) {
      setError(msg);
      return;
    }
    setBusy(true);
    const r = await api.updateTaunt(t.id, { text: editText.trim() });
    setBusy(false);
    if (r.ok) {
      apply(list.map((x) => (x.id === t.id ? r.data : x)));
      setEditingId(null);
      setError(null);
    } else setError(r.message);
  };

  const toggle = async (t: CustomTaunt): Promise<void> => {
    setBusy(true);
    const r = await api.updateTaunt(t.id, { enabled: !t.enabled });
    setBusy(false);
    if (r.ok) apply(list.map((x) => (x.id === t.id ? r.data : x)));
    else setError(r.message);
  };

  const remove = async (t: CustomTaunt): Promise<void> => {
    setBusy(true);
    const r = await api.deleteTaunt(t.id);
    setBusy(false);
    if (r.ok) apply(list.filter((x) => x.id !== t.id));
    else setError(r.message);
  };

  return (
    <Frame title="Custom taunts" tone="parchment" label="Custom taunts" testId="taunt-manager">
      <p className="muted">
        Short text lines you can send during a duel (one per round). They are just for fun and never
        change combat.
      </p>
      <form
        className="taunt-form"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        noValidate
      >
        <label className="field">
          <span>New taunt</span>
          <input
            data-testid="taunt-new-input"
            value={newText}
            maxLength={CUSTOM_TAUNT_MAX_LENGTH + 20}
            onChange={(e) => {
              setNewText(e.target.value);
              setError(null);
            }}
          />
        </label>
        <span className="muted" data-testid="taunt-count">
          {newText.trim().length}/{CUSTOM_TAUNT_MAX_LENGTH}
        </span>
        <GameButton type="submit" data-testid="taunt-add" disabled={busy}>
          Add taunt
        </GameButton>
      </form>
      {error !== null && (
        <p className="form-error" role="alert" data-testid="taunt-error">
          {error}
        </p>
      )}
      {loadError !== null && (
        <p className="form-error" role="alert" data-testid="taunt-load-error">
          {loadError}{' '}
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setLocal(null);
              reload();
            }}
          >
            Retry
          </button>
        </p>
      )}
      {loading && <p className="muted">Loading your taunts…</p>}
      <ul className="taunt-list">
        {list.map((t) => (
          <li
            key={t.id}
            className="taunt-row"
            data-testid={`taunt-item-${t.id}`}
            data-enabled={t.enabled}
          >
            {editingId === t.id ? (
              <>
                <input
                  className="taunt-row__input"
                  aria-label="Edit taunt text"
                  data-testid={`taunt-edit-input-${t.id}`}
                  value={editText}
                  onChange={(e) => {
                    setEditText(e.target.value);
                    setError(null);
                  }}
                />
                <button
                  type="button"
                  className="btn btn--primary"
                  data-testid={`taunt-save-${t.id}`}
                  disabled={busy}
                  onClick={() => {
                    void saveEdit(t);
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  data-testid={`taunt-cancel-${t.id}`}
                  onClick={() => {
                    setEditingId(null);
                    setError(null);
                  }}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span className={`taunt-row__text ${t.enabled ? '' : 'is-off'}`}>{t.text}</span>
                <label className="check toggle">
                  <input
                    type="checkbox"
                    checked={t.enabled}
                    disabled={busy}
                    data-testid={`taunt-toggle-${t.id}`}
                    onChange={() => {
                      void toggle(t);
                    }}
                  />
                  <span className="check__lever" aria-hidden="true" />
                  <span>On</span>
                </label>
                <button
                  type="button"
                  className="btn btn--ghost"
                  data-testid={`taunt-edit-${t.id}`}
                  onClick={() => {
                    setEditingId(t.id);
                    setEditText(t.text);
                    setError(null);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  data-testid={`taunt-delete-${t.id}`}
                  disabled={busy}
                  onClick={() => {
                    void remove(t);
                  }}
                >
                  Delete
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {!loading && list.length === 0 && loadError === null && (
        <p className="muted">No custom taunts yet.</p>
      )}
    </Frame>
  );
}

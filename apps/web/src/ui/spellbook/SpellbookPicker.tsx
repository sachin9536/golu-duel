import { useState } from 'react';
import type { ActionId, CharacterId } from '@golu/combat-engine';
import { ACTIONS } from '@golu/combat-engine';
import { ACTION_DISPLAY, DRAFT_SECTIONS, DRAFT_TEXT } from '@golu/shared';
import { GameButton } from '../common/GameButton';
import { PICK_COUNT, counterText, isComplete, lockedCards, togglePick } from './logic';

export interface SpellbookPickerProps {
  character: CharacterId;
  picks: readonly ActionId[];
  onChange: (picks: ActionId[]) => void;
  onRecommended: () => void;
  /** True once you are ready: the book is read-only until you cancel ready. */
  frozen?: boolean;
}

function CardFace({ id, extra }: { id: ActionId; extra?: string }) {
  const d = ACTION_DISPLAY[id];
  const cfg = ACTIONS[id];
  return (
    <>
      <span className="spell__glyph" aria-hidden="true">
        {d.glyph}
      </span>
      <span className="spell__name">{d.name}</span>
      <span className="spell__meta">
        {d.category} · {cfg.manaCost} mana
        {extra ? ` · ${extra}` : ''}
      </span>
    </>
  );
}

/** Grid of the 14 draft-pool cards plus the always-included cards. Never shows opponent picks. */
export function SpellbookPicker({
  character,
  picks,
  onChange,
  onRecommended,
  frozen = false,
}: SpellbookPickerProps) {
  const [detail, setDetail] = useState<ActionId | null>(null);
  const full = picks.length >= PICK_COUNT;
  const info = detail ?? picks[0] ?? null;

  return (
    <section className="spellbook" data-testid="spellbook" aria-label={DRAFT_TEXT.title}>
      <header className="spellbook__head">
        <h2 className="spellbook__title">{DRAFT_TEXT.title}</h2>
        <span
          className={`spellbook__count${isComplete(picks) ? ' is-full' : ''}`}
          data-testid="spellbook-counter"
          role="status"
          aria-live="polite"
        >
          {counterText(picks)}
        </span>
        <GameButton
          variant="secondary"
          data-testid="spellbook-recommended"
          disabled={frozen}
          onClick={onRecommended}
        >
          {DRAFT_TEXT.recommended}
        </GameButton>
      </header>
      <p className="spellbook__hint">{DRAFT_TEXT.hint}</p>

      <ul className="spellbook__locked" aria-label="Always in your hand">
        {lockedCards(character).map((id) => (
          <li
            key={id}
            className="spell spell--locked"
            style={{ ['--card' as string]: ACTION_DISPLAY[id].color }}
            data-testid={`spell-locked-${id}`}
          >
            <CardFace id={id} extra="always" />
            <span className="spell__lock" aria-hidden="true">
              🔒
            </span>
          </li>
        ))}
      </ul>

      {DRAFT_SECTIONS.map((section) => (
        <div key={section.category} className="spellbook__section">
          <h3 className="spellbook__sectionname">{section.name}</h3>
          <ul className="spellbook__grid">
            {section.actions.map((id) => {
              const on = picks.includes(id);
              const blocked = frozen || (!on && full);
              return (
                <li key={id}>
                  <button
                    type="button"
                    className={`spell${on ? ' is-picked' : ''}${blocked && !on ? ' is-dim' : ''}`}
                    style={{ ['--card' as string]: ACTION_DISPLAY[id].color }}
                    data-testid={`spell-${id}`}
                    aria-pressed={on}
                    aria-disabled={blocked}
                    onClick={() => {
                      setDetail(id);
                      if (!blocked) onChange(togglePick(picks, id));
                    }}
                  >
                    <CardFace id={id} />
                    {on && (
                      <span className="spell__tick" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {info !== null && (
        <p className="spellbook__detail" data-testid="spellbook-detail" aria-live="polite">
          <b>{ACTION_DISPLAY[info].name}.</b> {ACTION_DISPLAY[info].description}
        </p>
      )}
      {full && !frozen && (
        <p className="spellbook__note">Full. Tap a picked card to swap it out.</p>
      )}
    </section>
  );
}

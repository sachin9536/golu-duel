import { useEffect, useRef } from 'react';
import { ACTION_CATEGORIES, PREDICTION, type ActionCategory } from '@golu/combat-engine';
import { CATEGORY_DISPLAY } from '@golu/shared';
import { cssVars } from './cssVars';

/**
 * "Guess their move?" window. Opens after Lock In when a guess is possible. Picking a category or
 * "No guess" is what actually sends the action; Back returns to choosing. It only ever shows your
 * own side of the bet, never the opponent's guess.
 */
export function GuessModal({
  actionName,
  cost,
  busy,
  onPick,
  onBack,
}: {
  actionName: string;
  /** Total mana with the surcharge. */
  cost: number;
  busy: boolean;
  onPick: (category: ActionCategory | null) => void;
  onBack: () => void;
}) {
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onBack();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [onBack]);
  return (
    <div className="bm-guess-backdrop" data-testid="guess-modal-backdrop">
      <div
        className="bm-guess"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bm-guess-title"
        data-testid="prediction-picker"
        data-ready="true"
      >
        <div className="bm-guess__head">
          <span className="bm-guess__eye" aria-hidden="true">
            <svg viewBox="0 0 48 32">
              <path d="M2 16C9 6 17 2 24 2s15 4 22 14c-7 10-15 14-22 14S9 26 2 16Z" />
              <circle cx="24" cy="16" r="7.5" />
              <circle cx="24" cy="16" r="3.2" />
            </svg>
          </span>
          <div>
            <h2 id="bm-guess-title" className="bm-guess__title">
              Guess their move?
            </h2>
            <p className="bm-guess__sub" data-testid="prediction-status">
              Locking in {actionName}. Guess costs +{PREDICTION.surcharge} mana ({cost} total).
            </p>
          </div>
        </div>
        <div className="bm-guess__grid" role="group" aria-label="Guess the opponent's move type">
          {ACTION_CATEGORIES.map((c, i) => (
            <button
              key={c}
              ref={i === 0 ? firstRef : undefined}
              type="button"
              className="bm-guess__cat"
              data-testid={`prediction-${c}`}
              aria-label={`Guess ${CATEGORY_DISPLAY[c].name}`}
              aria-disabled={busy}
              style={cssVars({ '--card': CATEGORY_DISPLAY[c].color })}
              onClick={() => {
                if (!busy) onPick(c);
              }}
            >
              <span className="bm-guess__glyph" aria-hidden="true">
                {CATEGORY_DISPLAY[c].glyph}
              </span>
              <span>{CATEGORY_DISPLAY[c].name}</span>
            </button>
          ))}
        </div>
        <p className="bm-guess__rule" data-testid="prediction-reason">
          Right: +{PREDICTION.manaReward} mana and +{PREDICTION.chargeReward} charge. Wrong: no
          guess next round.
        </p>
        <div className="bm-guess__foot">
          <button
            type="button"
            className="bm-guess__back"
            data-testid="guess-back"
            onClick={onBack}
          >
            ← Back
          </button>
          <button
            type="button"
            className="bm-guess__none"
            data-testid="prediction-none"
            aria-disabled={busy}
            onClick={() => {
              if (!busy) onPick(null);
            }}
          >
            No guess
          </button>
        </div>
      </div>
    </div>
  );
}

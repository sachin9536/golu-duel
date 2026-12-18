import { useState } from 'react';
import type { StatusEffect } from '@golu/combat-engine';
import { STATUS_DISPLAY } from '@golu/shared';

/**
 * Status icons. The description is reachable without hover: tap/click (or Enter/Space) toggles it
 * inline below the icons, and the accessible name always includes it.
 */
export function StatusChips({ statuses, slot }: { statuses: StatusEffect[]; slot: number }) {
  const [open, setOpen] = useState<string | null>(null);
  if (statuses.length === 0) return <ul className="chips" aria-label="No status effects" />;
  const openStatus = statuses.find((s) => s.id === open);
  const openInfo = openStatus ? STATUS_DISPLAY[openStatus.id] : null;
  return (
    <div className="chips-wrap">
      <ul className="chips" aria-label="Status effects">
        {statuses.map((s) => {
          const d = STATUS_DISPLAY[s.id];
          const expanded = open === s.id;
          return (
            <li
              key={s.id}
              className={`chip chip--${s.id}${expanded ? ' chip--open' : ''}`}
              data-testid={`status-${slot}-${s.id}`}
            >
              <button
                type="button"
                className="chip__btn"
                aria-expanded={expanded}
                aria-label={`${d.name}: ${d.description}`}
                onClick={() => {
                  setOpen(expanded ? null : s.id);
                }}
              >
                <span className="chip__glyph" aria-hidden="true">
                  {d.glyph}
                </span>
                <span className="chip__name">{d.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {openInfo && (
        <p className="chip__tip" role="note">
          <strong>{openInfo.name}.</strong> {openInfo.description}
        </p>
      )}
    </div>
  );
}

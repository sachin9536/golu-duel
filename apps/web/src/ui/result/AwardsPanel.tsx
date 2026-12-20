import type { Award, AwardId } from '@golu/shared';
import '../../styles/awards.css';

const AWARD_GLYPH: Readonly<Record<AwardId, string>> = {
  biggest_scam: '🎭',
  brain_read: '🧠',
  savitas_favorite: '🐱',
  zero_chill: '🔥',
  clutch_survivor: '🛟',
};

/** "you" / "opponent" from the viewer's side, or just the name when nobody is the viewer. */
export function awardHolder(
  award: Award,
  names: readonly [string, string],
  viewerSlot: 1 | 2 | null,
): string {
  const name = names[award.slot - 1] ?? `Player ${award.slot}`;
  if (viewerSlot === null) return name;
  return award.slot === viewerSlot ? `You (${name})` : `Opponent (${name})`;
}

/**
 * Funny awards: only the ones that were earned (0 to 3) as trophy cards. Renders nothing for an
 * old match without awards. The text comes from the server's award data (never recomputed here).
 */
export function AwardsPanel({
  awards,
  names,
  viewerSlot,
}: {
  awards: readonly Award[] | undefined | null;
  names: readonly [string, string];
  viewerSlot: 1 | 2 | null;
}) {
  if (!awards || awards.length === 0) return null;
  const shown = awards.slice(0, 3);
  return (
    <section className="awards" data-testid="awards" aria-label="Match awards">
      <h2 className="awards__title">Awards</h2>
      <ul className="awards__list">
        {shown.map((a) => (
          <li
            key={a.id}
            className={`award${viewerSlot !== null && a.slot === viewerSlot ? ' is-mine' : ''}`}
            data-testid={`award-${a.id}`}
            data-slot={a.slot}
          >
            <span className="award__trophy" aria-hidden="true">
              {AWARD_GLYPH[a.id]}
            </span>
            <h3 className="award__name">{a.title}</h3>
            <p className="award__sub">{a.subtitle}</p>
            <p className="award__who" data-testid={`award-holder-${a.id}`}>
              <span aria-hidden="true">🏆 </span>
              {awardHolder(a, names, viewerSlot)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

import type { ActionId, Element } from '@golu/combat-engine';

/**
 * Code-drawn card art: one sigil per element, with a few bespoke ones for non-elemental actions.
 * Pure decoration (aria-hidden); the card's text carries the meaning.
 */
function Shape({ element, id, color }: { element: Element; id: ActionId; color: string }) {
  if (id === 'dodge') {
    return (
      <g fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round">
        <path d="M14 38 Q26 14 42 24 Q54 32 46 44" />
        <path d="M10 48 Q26 28 40 36" opacity="0.7" />
        <path d="M44 14 L54 20 L46 28" />
      </g>
    );
  }
  if (id === 'counterspell') {
    return (
      <g fill="none" stroke="#fff" strokeWidth="3.5" strokeLinejoin="round">
        <circle cx="32" cy="32" r="20" />
        <path d="M32 12 L48 40 H16 Z" />
        <path d="M32 52 L16 24 H48 Z" opacity="0.7" />
      </g>
    );
  }
  if (id === 'banka_yadav') {
    return (
      <g>
        <path
          d="M32 4 L38 24 L58 20 L42 34 L54 52 L34 44 L28 60 L24 42 L6 48 L20 32 L8 16 L28 24 Z"
          fill="#fff"
        />
        <circle cx="32" cy="32" r="9" fill={color} />
      </g>
    );
  }
  if (id === 'billi_summon') {
    return (
      <g fill="#fff">
        <path d="M12 30 L14 10 L26 20 Q32 18 38 20 L50 10 L52 30 Q56 46 32 54 Q8 46 12 30 Z" />
        <circle cx="24" cy="34" r="3.2" fill={color} />
        <circle cx="40" cy="34" r="3.2" fill={color} />
        <path d="M28 42 L32 46 L36 42 Z" fill={color} />
      </g>
    );
  }
  if (id === 'khushi_steal') {
    return (
      <g>
        <circle cx="32" cy="32" r="20" fill="#fff" />
        <circle cx="32" cy="32" r="14" fill="none" stroke={color} strokeWidth="3.5" />
        <path d="M30 22 H36 M33 22 V42 M28 42 H38" stroke={color} strokeWidth="3.5" fill="none" />
      </g>
    );
  }
  if (id === 'lallu_defence') {
    return (
      <g>
        <path d="M32 6 L54 14 V32 Q54 50 32 58 Q10 50 10 32 V14 Z" fill="#fff" />
        <path d="M32 14 L46 19 V32 Q46 44 32 50 Z" fill={color} opacity="0.85" />
      </g>
    );
  }
  switch (element) {
    case 'fire':
      return (
        <g fill="#fff">
          <path d="M32 4 Q48 20 46 36 Q44 56 32 58 Q18 56 16 40 Q16 28 26 20 Q26 30 32 32 Q34 18 32 4 Z" />
          <path d="M32 58 Q24 52 26 44 Q30 38 34 46 Q40 50 32 58 Z" fill={color} />
        </g>
      );
    case 'water':
      return (
        <g fill="#fff">
          <path d="M32 6 Q50 28 48 40 Q46 56 32 56 Q18 56 16 40 Q14 28 32 6 Z" />
          <path
            d="M20 42 Q26 36 32 42 T44 42"
            stroke={color}
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      );
    case 'ice':
      return (
        <g fill="#fff">
          <path d="M32 4 L42 28 L32 60 L22 28 Z" />
          <path d="M10 22 L30 30 L10 40 Z" opacity="0.85" />
          <path d="M54 22 L34 30 L54 40 Z" opacity="0.85" />
          <path d="M32 14 L36 28 L32 44 L28 28 Z" fill={color} />
        </g>
      );
    case 'lightning':
      return (
        <g>
          <path d="M38 2 L14 36 H28 L22 62 L52 24 H34 Z" fill="#fff" />
          <path d="M36 10 L24 34 H34 L30 48 L44 28 H32 Z" fill={color} opacity="0.9" />
        </g>
      );
    case 'shadow':
      return (
        <g>
          <circle cx="32" cy="32" r="22" fill="#fff" />
          <circle cx="40" cy="28" r="18" fill={color} />
          <circle cx="22" cy="44" r="4" fill="#fff" opacity="0.8" />
          <circle cx="50" cy="52" r="3" fill="#fff" opacity="0.7" />
        </g>
      );
    case 'earth':
      return (
        <g fill="#fff">
          <path d="M4 56 L20 24 L30 40 L40 14 L60 56 Z" />
          <path d="M40 14 L50 36 L42 36 L36 28 Z" fill={color} opacity="0.85" />
          <path d="M4 56 H60 V60 H4 Z" opacity="0.6" />
        </g>
      );
    case 'none':
      return (
        <g fill="#fff">
          <path d="M32 6 L54 14 V32 Q54 50 32 58 Q10 50 10 32 V14 Z" />
          <circle cx="32" cy="32" r="9" fill={color} />
        </g>
      );
  }
}

export function Sigil({
  element,
  actionId,
  color,
  className = 'bt-sigil',
}: {
  element: Element;
  actionId: ActionId;
  color: string;
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <Shape element={element} id={actionId} color={color} />
    </svg>
  );
}

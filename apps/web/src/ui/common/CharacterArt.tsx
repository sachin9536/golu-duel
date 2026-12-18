import { useId, type ReactNode } from 'react';
import type { CharacterId } from '@golu/combat-engine';
import { CHARACTER_DISPLAY } from '@golu/shared';

function shade(hex: string, f: number): string {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  const c = (v: number): number => Math.min(255, Math.round(v * f));
  return `rgb(${c((n >> 16) & 255)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}

const SKIN = '#ffd9b8';
const SKIN_SHADE = '#f0b890';
const INK = '#2a1a2e';

export type ArtVariant = 'full' | 'portrait';

interface Look {
  /** Drawn behind the head (hair, hood back). */
  behind?: ReactNode;
  /** Drawn on the face (beard, mask, goggles). */
  face?: ReactNode;
  /** Hat, hood front, crown. */
  hat: ReactNode;
  /** Staff top (replaces the plain orb). Centred on (98, 38). */
  staffHead: ReactNode;
  /** Robe decoration (sash, emblem, pauldrons). */
  robe?: ReactNode;
  eyeColor?: string;
}

function looks(id: CharacterId, c: string, a: string): Look {
  const dark = shade(c, 0.6);
  const mid = shade(c, 0.8);
  switch (id) {
    case 'pyromancer':
      return {
        behind: <path d="M42 62 Q38 78 46 82 L74 82 Q82 78 78 62 Z" fill="#a8321a" />,
        hat: (
          <g>
            <path d="M34 50 Q60 40 86 50 Q60 56 34 50 Z" fill={dark} />
            <path d="M42 48 Q46 20 70 6 Q64 24 78 48 Z" fill={c} />
            <path d="M70 6 Q84 4 88 18 Q78 12 70 6 Z" fill={mid} />
            <rect x="42" y="42" width="38" height="6" rx="2" fill={a} />
            <path d="M60 36 Q56 42 60 44 Q64 42 60 36 Z" fill="#ff5a1f" />
          </g>
        ),
        face: (
          <g>
            <path d="M48 70 Q60 84 72 70 Q60 76 48 70 Z" fill="#a8321a" />
            <path d="M52 66 Q60 63 68 66 Q60 69 52 66 Z" fill="#a8321a" />
          </g>
        ),
        staffHead: (
          <g>
            <path d="M98 50 L92 40 Q90 30 98 18 Q99 26 105 30 Q108 40 98 50 Z" fill="#ff7a2f" />
            <path d="M98 46 Q93 40 98 32 Q103 40 98 46 Z" fill="#ffe14d" className="ca-orb" />
          </g>
        ),
        robe: (
          <g>
            <path
              d="M30 140 L36 122 L44 140 L52 120 L60 140 L68 120 L76 140 L84 122 L90 140 Z"
              fill="#ff7a2f"
              opacity="0.85"
            />
            <circle cx="60" cy="96" r="6" fill={a} stroke={dark} strokeWidth="2" />
          </g>
        ),
        eyeColor: '#7a2a10',
      };
    case 'frost_witch':
      return {
        behind: (
          <g>
            <path d="M40 60 Q32 96 44 122 Q50 100 46 76 Z" fill="#dff6ff" />
            <path d="M80 60 Q90 90 80 112 Q72 96 76 76 Z" fill="#dff6ff" />
          </g>
        ),
        hat: (
          <g>
            <ellipse cx="60" cy="50" rx="30" ry="7" fill="#f6fdff" />
            <path d="M38 48 Q44 24 64 10 Q74 8 84 22 Q70 22 80 48 Z" fill={c} />
            <path d="M84 22 Q96 28 92 38 Q86 32 84 22 Z" fill={mid} />
            <path d="M36 48 Q60 56 84 48 L84 54 Q60 62 36 54 Z" fill="#f6fdff" />
            <path
              d="M60 28 l0 12 M54 31 l12 6 M66 31 l-12 6"
              stroke={a}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        ),
        face: (
          <g>
            <circle cx="49" cy="70" r="3" fill="#ffb3c7" opacity="0.7" />
            <circle cx="71" cy="70" r="3" fill="#ffb3c7" opacity="0.7" />
          </g>
        ),
        staffHead: (
          <g>
            <path
              d="M98 20 L108 36 L98 54 L88 36 Z"
              fill="#bff0ff"
              stroke="#6ec6ff"
              strokeWidth="2"
            />
            <path
              d="M98 20 L98 54 M88 36 L108 36"
              stroke="#fff"
              strokeWidth="1.5"
              opacity="0.8"
              className="ca-orb"
            />
          </g>
        ),
        robe: (
          <g>
            <path d="M32 138 Q60 126 88 138 L90 146 Q60 134 30 146 Z" fill="#f6fdff" />
            <path
              d="M60 94 l0 14 M53 98 l14 6 M67 98 l-14 6"
              stroke="#e0f7ff"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        ),
        eyeColor: '#1d5c8a',
      };
    case 'stormcaller':
      return {
        behind: (
          <path
            d="M42 58 L38 48 L46 52 L48 40 L54 50 L60 38 L66 50 L72 40 L74 52 L82 48 L78 58 Z"
            fill="#ffd93d"
          />
        ),
        hat: (
          <g>
            <ellipse cx="60" cy="48" rx="34" ry="6" fill={dark} />
            <path d="M40 46 Q42 28 60 24 Q78 28 80 46 Z" fill={c} />
            <rect x="40" y="40" width="40" height="6" fill={a} />
            <path d="M62 26 L54 38 L60 38 L56 48 L68 34 L62 34 Z" fill="#fff6a8" />
            <path d="M80 36 Q98 24 100 12 Q92 22 80 30 Z" fill="#ff5fa2" />
          </g>
        ),
        face: (
          <g>
            <rect
              x="44"
              y="56"
              width="14"
              height="9"
              rx="4"
              fill="#9fe8ff"
              opacity="0.8"
              stroke={INK}
              strokeWidth="2"
            />
            <rect
              x="62"
              y="56"
              width="14"
              height="9"
              rx="4"
              fill="#9fe8ff"
              opacity="0.8"
              stroke={INK}
              strokeWidth="2"
            />
            <path d="M58 60 L62 60" stroke={INK} strokeWidth="2" />
          </g>
        ),
        staffHead: (
          <g>
            <path
              d="M98 14 L88 36 L97 36 L92 56 L110 30 L100 30 L106 14 Z"
              fill="#ffe14d"
              stroke="#a87a00"
              strokeWidth="2"
              strokeLinejoin="round"
              className="ca-orb"
            />
            <circle cx="98" cy="36" r="16" fill="#ffe14d" opacity="0.18" />
          </g>
        ),
        robe: (
          <g>
            <path
              d="M60 92 L52 106 L58 106 L54 120 L68 102 L62 102 L66 92 Z"
              fill="#ffd93d"
              stroke={dark}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="36" cy="92" r="6" fill={a} />
            <circle cx="84" cy="92" r="6" fill={a} />
          </g>
        ),
        eyeColor: '#2a2a6a',
      };
    case 'necromancer':
      return {
        behind: <path d="M36 70 Q36 36 60 32 Q84 36 84 70 L84 88 L36 88 Z" fill={dark} />,
        hat: (
          <g>
            <path d="M32 90 Q26 38 60 26 Q94 38 88 90 Q80 60 60 56 Q40 60 32 90 Z" fill={c} />
            <path d="M36 44 Q30 30 38 22 Q40 34 48 38 Z" fill="#e8e0d0" />
            <path d="M84 44 Q90 30 82 22 Q80 34 72 38 Z" fill="#e8e0d0" />
            <circle cx="60" cy="42" r="6" fill="#e8e0d0" />
            <circle cx="58" cy="41" r="1.5" fill={INK} />
            <circle cx="62" cy="41" r="1.5" fill={INK} />
            <rect x="58" y="44" width="4" height="3" fill={INK} />
          </g>
        ),
        face: (
          <g>
            <path
              d="M50 74 Q60 79 70 74"
              fill="none"
              stroke="#6a4a8a"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M46 62 Q50 60 54 62 M66 62 Q70 60 74 62"
              stroke="#6a4a8a"
              strokeWidth="1.5"
              fill="none"
            />
          </g>
        ),
        staffHead: (
          <g>
            <path
              d="M98 54 L98 30 Q98 14 112 16 Q108 22 108 28"
              fill="none"
              stroke="#7a4b24"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle cx="106" cy="32" r="9" fill="#c7f9cc" className="ca-orb" />
            <circle cx="103" cy="30" r="2.2" fill={INK} />
            <circle cx="109" cy="30" r="2.2" fill={INK} />
            <rect x="104" y="34" width="4" height="4" fill={INK} />
          </g>
        ),
        robe: (
          <g>
            <path d="M44 86 Q60 100 76 86 L74 96 Q60 108 46 96 Z" fill="#e8e0d0" />
            <circle cx="60" cy="112" r="5" fill="#c7f9cc" opacity="0.9" />
          </g>
        ),
        eyeColor: '#7bffb0',
      };
    case 'earth_guardian':
      return {
        behind: <rect x="38" y="56" width="44" height="30" rx="12" fill="#5a8a3a" />,
        hat: (
          <g>
            <path d="M38 52 Q40 30 60 26 Q80 30 82 52 Q60 44 38 52 Z" fill="#8a5a38" />
            <path d="M38 52 Q60 44 82 52 L82 56 Q60 49 38 56 Z" fill="#6e4528" />
            <path
              d="M44 38 Q36 28 42 20 Q48 28 50 36 Z M76 38 Q84 28 78 20 Q72 28 70 36 Z"
              fill={a}
            />
            <path d="M56 32 Q60 18 64 32 Z" fill="#b6e07a" />
            <rect
              x="54"
              y="38"
              width="12"
              height="6"
              rx="2"
              fill="#6e4528"
              stroke="#4a2d18"
              strokeWidth="1"
            />
          </g>
        ),
        face: (
          <g>
            <path
              d="M42 70 Q44 96 60 100 Q76 96 78 70 Q70 82 60 82 Q50 82 42 70 Z"
              fill="#7bb04a"
            />
            <path
              d="M52 74 Q60 78 68 74"
              fill="none"
              stroke="#e8f6c8"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        ),
        staffHead: (
          <g>
            <path
              d="M88 44 L90 28 L100 22 L110 30 L108 46 L96 52 Z"
              fill="#9a7048"
              stroke="#5a3a20"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M92 30 L100 26 L106 32" fill="none" stroke="#c9a070" strokeWidth="2" />
            <circle cx="100" cy="36" r="5" fill="#90be6d" className="ca-orb" />
          </g>
        ),
        robe: (
          <g>
            <path d="M24 130 L30 118 L38 128 L46 116 L54 128 Z" fill="#6e4528" opacity="0.7" />
            <rect x="40" y="100" width="40" height="8" rx="3" fill="#6e4528" />
            <rect
              x="54"
              y="98"
              width="12"
              height="12"
              rx="3"
              fill="#90be6d"
              stroke="#3a5a20"
              strokeWidth="2"
            />
            <ellipse
              cx="34"
              cy="90"
              rx="9"
              ry="6"
              fill="#8a6a48"
              stroke="#4a2d18"
              strokeWidth="1.5"
            />
            <ellipse
              cx="86"
              cy="90"
              rx="9"
              ry="6"
              fill="#8a6a48"
              stroke="#4a2d18"
              strokeWidth="1.5"
            />
          </g>
        ),
        eyeColor: '#3a2a14',
      };
    case 'shadow_mage':
    default:
      return {
        behind: <path d="M36 72 Q34 34 60 30 Q86 34 84 72 L84 90 L36 90 Z" fill="#240a48" />,
        hat: (
          <g>
            <path d="M32 92 Q26 36 60 22 Q94 36 88 92 Q82 56 60 52 Q38 56 32 92 Z" fill={c} />
            <path d="M52 34 Q62 28 70 38 Q60 34 56 42 Q52 40 52 34 Z" fill={a} opacity="0.95" />
            <path
              d="M40 60 Q60 48 80 60"
              stroke="#ff70a6"
              strokeWidth="2"
              fill="none"
              opacity="0.8"
            />
          </g>
        ),
        face: (
          <g>
            <path d="M42 68 Q60 60 78 68 L78 84 Q60 94 42 84 Z" fill="#1a0838" opacity="0.92" />
            <path d="M46 70 Q60 64 74 70" stroke="#ff70a6" strokeWidth="1.5" fill="none" />
          </g>
        ),
        staffHead: (
          <g>
            <path
              d="M98 16 Q114 22 112 40 Q108 54 92 52 Q104 46 104 36 Q104 26 98 16 Z"
              fill="#c9a6ff"
            />
            <circle cx="96" cy="36" r="8" fill="#ff70a6" className="ca-orb" />
          </g>
        ),
        robe: (
          <g>
            <path d="M60 90 L68 104 L60 118 L52 104 Z" fill="#ff70a6" opacity="0.9" />
            <path d="M24 140 Q34 128 30 118 Q44 130 40 142 Z" fill="#240a48" opacity="0.8" />
            <path d="M96 142 Q88 128 92 118 Q80 130 82 142 Z" fill="#240a48" opacity="0.8" />
          </g>
        ),
        eyeColor: '#ff70a6',
      };
  }
}

/** Original character art drawn with plain SVG shapes (no external assets). */
export function CharacterArt({
  id,
  size = 96,
  facing = 'right',
  variant = 'full',
  idle = false,
}: {
  id: CharacterId;
  /** Rendered width in px. */
  size?: number;
  facing?: 'left' | 'right';
  /** `portrait` crops to the head and hat for medallions. */
  variant?: ArtVariant;
  /** Gentle idle animation (breathing, blinking, orb pulse). Respects reduced motion via CSS. */
  idle?: boolean;
}) {
  const d = CHARACTER_DISPLAY[id];
  const uid = useId().replace(/:/g, '');
  const look = looks(id, d.color, d.accent);
  const portrait = variant === 'portrait';
  const robeLight = shade(d.color, 1.25);
  const robeDark = shade(d.color, 0.6);
  const eye = look.eyeColor ?? INK;
  const viewBox = portrait ? '24 6 72 76' : '0 0 120 160';
  const h = portrait ? size * (76 / 72) : size * (160 / 120);
  return (
    <svg
      className={`character-art character-art--${variant}${idle ? ' character-art--idle' : ''}`}
      width={size}
      height={h}
      viewBox={viewBox}
      role="img"
      aria-label={d.name}
      style={facing === 'left' ? { transform: 'scaleX(-1)' } : undefined}
    >
      <defs>
        <linearGradient id={`${uid}-robe`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={robeLight} />
          <stop offset="1" stopColor={robeDark} />
        </linearGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor={d.accent} stopOpacity="0.8" />
          <stop offset="1" stopColor={d.accent} stopOpacity="0" />
        </radialGradient>
      </defs>
      {!portrait && (
        <>
          <ellipse cx="60" cy="152" rx="40" ry="6" fill="rgba(0,0,0,0.35)" />
          <g className="ca-staff">
            <circle cx="98" cy="36" r="22" fill={`url(#${uid}-glow)`} className="ca-glow" />
            <line
              x1="98"
              y1="152"
              x2="98"
              y2="48"
              stroke="#5a3418"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <line
              x1="98"
              y1="152"
              x2="98"
              y2="48"
              stroke="#a87038"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {look.staffHead}
          </g>
        </>
      )}
      <g className="ca-body">
        {!portrait && (
          <g>
            <path
              d="M34 88 Q60 74 86 88 L104 148 Q60 158 16 148 Z"
              fill={`url(#${uid}-robe)`}
              stroke={robeDark}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M60 90 L60 150" stroke={robeDark} strokeWidth="2" opacity="0.35" />
            <path
              d="M40 100 Q36 126 30 146 M80 100 Q84 126 90 146"
              stroke={robeDark}
              strokeWidth="2"
              fill="none"
              opacity="0.3"
            />
            <path
              d="M18 142 Q60 152 102 142 L104 148 Q60 158 16 148 Z"
              fill={d.accent}
              stroke={robeDark}
              strokeWidth="1.5"
            />
            <path
              d="M40 104 Q60 112 80 104 L80 110 Q60 118 40 110 Z"
              fill={d.accent}
              opacity="0.9"
            />
            {look.robe}
            <path
              d="M34 90 Q20 106 24 126 L38 124 Q38 108 46 98 Z"
              fill={`url(#${uid}-robe)`}
              stroke={robeDark}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="30" cy="128" r="5.5" fill={SKIN} stroke={SKIN_SHADE} strokeWidth="1.5" />
            <path
              d="M80 88 Q96 92 100 106 L88 112 Q84 100 74 98 Z"
              fill={`url(#${uid}-robe)`}
              stroke={robeDark}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="98" cy="104" r="5.5" fill={SKIN} stroke={SKIN_SHADE} strokeWidth="1.5" />
          </g>
        )}
        <g className="ca-head">
          {look.behind}
          <rect x="53" y="78" width="14" height="10" rx="4" fill={SKIN_SHADE} />
          <ellipse
            cx="60"
            cy="64"
            rx="19"
            ry="19.5"
            fill={SKIN}
            stroke={SKIN_SHADE}
            strokeWidth="1.5"
          />
          <g className="ca-eyes">
            <ellipse cx="52" cy="64" rx="3.4" ry="4" fill="#fff" />
            <ellipse cx="68" cy="64" rx="3.4" ry="4" fill="#fff" />
            <circle cx="53" cy="65" r="2.3" fill={eye} />
            <circle cx="69" cy="65" r="2.3" fill={eye} />
            <circle cx="53.8" cy="64" r="0.8" fill="#fff" />
            <circle cx="69.8" cy="64" r="0.8" fill="#fff" />
          </g>
          <path
            d="M54 73 Q60 78 66 73"
            stroke={INK}
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          {look.face}
          {look.hat}
        </g>
      </g>
    </svg>
  );
}

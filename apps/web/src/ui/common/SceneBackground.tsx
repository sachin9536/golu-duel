import { memo } from 'react';

/** Deterministic pseudo-random in [0, 1) so the background is stable between renders. */
function rnd(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const STARS = Array.from({ length: 46 }, (_, i) => ({
  left: rnd(i, 1) * 100,
  top: rnd(i, 2) * 62,
  size: 1.5 + rnd(i, 3) * 2.5,
  delay: rnd(i, 4) * 5,
  dur: 2.5 + rnd(i, 5) * 3.5,
}));
const MOTES = Array.from({ length: 16 }, (_, i) => ({
  left: rnd(i, 6) * 100,
  size: 4 + rnd(i, 7) * 6,
  delay: -rnd(i, 8) * 18,
  dur: 12 + rnd(i, 9) * 14,
  drift: (rnd(i, 10) - 0.5) * 120,
  hue: i % 3,
}));
const RUNES = [
  { left: 8, top: 22, size: 70, dur: 60, rev: false },
  { left: 82, top: 14, size: 54, dur: 48, rev: true },
  { left: 66, top: 46, size: 40, dur: 36, rev: false },
];

function Rune({ n }: { n: number }) {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="44" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <circle r="34" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 6" />
      <path
        d={
          n === 0
            ? 'M0 -30 L26 15 L-26 15 Z M0 30 L-26 -15 L26 -15 Z'
            : n === 1
              ? 'M0 -30 L0 30 M-26 -15 L26 15 M26 -15 L-26 15'
              : 'M-24 -24 L24 -24 L24 24 L-24 24 Z M0 -30 L30 0 L0 30 L-30 0 Z'
        }
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Living night-sky backdrop shared by every non-battle scene: gradient sky, twinkling stars, moon,
 * slow runes, parallax mountains and drifting motes. Pure CSS/SVG; static under reduced motion.
 */
export const SceneBackground = memo(function SceneBackground() {
  return (
    <div className="scene-bg" aria-hidden="true" data-testid="scene-bg">
      <div className="scene-bg__sky" />
      <div className="scene-bg__stars">
        {STARS.map((s, i) => (
          <i
            key={i}
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              animationDelay: `${s.delay}s`,
              animationDuration: `${s.dur}s`,
            }}
          />
        ))}
      </div>
      <div className="scene-bg__moon" />
      {RUNES.map((r, i) => (
        <div
          key={i}
          className={`scene-bg__rune${r.rev ? ' is-rev' : ''}`}
          style={{
            left: `${r.left}%`,
            top: `${r.top}%`,
            width: r.size,
            height: r.size,
            animationDuration: `${r.dur}s`,
          }}
        >
          <Rune n={i} />
        </div>
      ))}
      <div className="scene-bg__glow" />
      <svg
        className="scene-bg__ridge scene-bg__ridge--far"
        viewBox="0 0 1200 200"
        preserveAspectRatio="none"
      >
        <path
          d="M0 200 L0 110 L90 60 L170 105 L260 40 L350 100 L450 55 L540 110 L640 50 L740 105 L830 45 L930 100 L1020 60 L1110 105 L1200 70 L1200 200 Z"
          fill="#2a1a63"
        />
      </svg>
      <svg
        className="scene-bg__ridge scene-bg__ridge--mid"
        viewBox="0 0 1200 200"
        preserveAspectRatio="none"
      >
        <path
          d="M0 200 L0 130 Q80 70 170 125 Q270 60 380 130 Q480 85 580 135 Q690 70 790 130 Q900 80 1000 135 Q1100 90 1200 125 L1200 200 Z"
          fill="#1d1145"
        />
      </svg>
      <svg
        className="scene-bg__ridge scene-bg__ridge--near"
        viewBox="0 0 1200 200"
        preserveAspectRatio="none"
      >
        <path
          d="M0 200 L0 150 Q150 110 300 150 Q450 120 600 155 Q750 115 900 150 Q1050 120 1200 150 L1200 200 Z"
          fill="#120a2c"
        />
      </svg>
      <div className="scene-bg__motes">
        {MOTES.map((m, i) => (
          <i
            key={i}
            className={`mote mote--${m.hue}`}
            style={{
              left: `${m.left}%`,
              width: m.size,
              height: m.size,
              animationDelay: `${m.delay}s`,
              animationDuration: `${m.dur}s`,
              ['--drift' as string]: `${m.drift}px`,
            }}
          />
        ))}
      </div>
      <div className="scene-bg__vignette" />
    </div>
  );
});

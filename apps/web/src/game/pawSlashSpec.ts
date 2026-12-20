/**
 * Pure spec for Savita Billi's paw-slash (rules 2.2.0 §17.4): where the attacking cat is, and how
 * it is posed, at every moment of the attack, per slash outcome. Plus the geometry/timing of the
 * three claw strokes. No Phaser, no rules: the outcome comes from the BILLI_SUMMONED event.
 */

export type SlashOutcome = 'landed' | 'dodged' | 'countered' | 'reflected';

export interface Vec {
  x: number;
  y: number;
}

/** Where the cat starts (`home`), where the opponent's face is, and which way the cat attacks. */
export interface PawGeom {
  home: Vec;
  face: Vec;
  /** +1 when the attacker is on the left (attacks towards +x), -1 on the right. */
  dir: 1 | -1;
}

/**
 * Cat pose in the attacker's own frame: `angle` is degrees, negative = nose up (the scene
 * multiplies it by `dir`), `sx`/`sy` are squash-and-stretch multipliers on top of the base scale.
 */
export interface PawPose {
  x: number;
  y: number;
  angle: number;
  sx: number;
  sy: number;
}

/** Fractions of the awaited part of the step (the return hop runs afterwards in the background). */
export const PAW_PHASES = { crouch: 0.1, leap: 0.26, slash: 0.32, react: 0.32 } as const;
export type PawPhase = keyof typeof PAW_PHASES;

/** Of the step duration: how long the cat takes to hop home afterwards (not awaited). */
export const PAW_RETURN_FRACTION = 0.5;

/** How far in front of the face the cat clings, and the height difference cat-centre vs. face. */
export const CONTACT_GAP = 34;
export const CAT_CENTRE_DY = 28;
const LEAP_ARC = 74;
const SKID_PAST = 118;
const SKID_EXTRA = 34;
/** Repelled cats stop this far along the way. */
const BARRIER_AT = 0.55;

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
const easeOut = (u: number): number => 1 - (1 - u) * (1 - u);
const easeIn = (u: number): number => u * u;

export interface PawTiming {
  crouchMs: number;
  leapMs: number;
  slashMs: number;
  reactMs: number;
  /** Awaited part. */
  totalMs: number;
  returnMs: number;
}

export function pawTiming(stepMs: number): PawTiming {
  const crouchMs = Math.round(stepMs * PAW_PHASES.crouch);
  const leapMs = Math.round(stepMs * PAW_PHASES.leap);
  const slashMs = Math.round(stepMs * PAW_PHASES.slash);
  const reactMs = Math.round(stepMs * PAW_PHASES.react);
  return {
    crouchMs,
    leapMs,
    slashMs,
    reactMs,
    totalMs: crouchMs + leapMs + slashMs + reactMs,
    returnMs: Math.round(stepMs * PAW_RETURN_FRACTION),
  };
}

/** Which phase a normalised time t (0..1 over the awaited part) falls in, and progress in it. */
export function phaseAt(t: number): { phase: PawPhase; u: number } {
  const c = clamp01(t);
  let start = 0;
  for (const phase of ['crouch', 'leap', 'slash', 'react'] as const) {
    const len = PAW_PHASES[phase];
    if (c <= start + len + 1e-9 || phase === 'react')
      return { phase, u: clamp01((c - start) / len) };
    start += len;
  }
  return { phase: 'react', u: 1 };
}

/** Where the cat clings to the face. */
export function contactPoint(g: PawGeom): Vec {
  return { x: g.face.x - g.dir * CONTACT_GAP, y: g.face.y + CAT_CENTRE_DY };
}

/** Where a dodged cat ends up after sailing past. */
export function overshootPoint(g: PawGeom): Vec {
  return { x: g.face.x + g.dir * SKID_PAST, y: g.home.y };
}

/** Where a countered/reflected cat hits the invisible barrier. */
export function barrierPoint(g: PawGeom): Vec {
  const c = contactPoint(g);
  return { x: lerp(g.home.x, c.x, BARRIER_AT), y: lerp(g.home.y, c.y, BARRIER_AT) - 14 };
}

function leapTarget(outcome: SlashOutcome, g: PawGeom): Vec {
  return outcome === 'countered' || outcome === 'reflected' ? barrierPoint(g) : contactPoint(g);
}

/** The attacking cat is drawn a bit bigger than at rest so the claws read. */
export const ATTACK_SCALE = 1.15;

/** Pose at normalised time t over the awaited part of the step. */
export function pawPose(outcome: SlashOutcome, g: PawGeom, t: number): PawPose {
  const p = basePose(outcome, g, t);
  const { phase, u } = phaseAt(t);
  const k = phase === 'crouch' ? 1 : phase === 'leap' ? lerp(1, ATTACK_SCALE, u) : ATTACK_SCALE;
  return { ...p, sx: p.sx * k, sy: p.sy * k };
}

function basePose(outcome: SlashOutcome, g: PawGeom, t: number): PawPose {
  const { phase, u } = phaseAt(t);
  const target = leapTarget(outcome, g);
  switch (phase) {
    case 'crouch':
      return { x: g.home.x, y: g.home.y, angle: 0, sx: lerp(1, 1.12, u), sy: lerp(1, 0.76, u) };
    case 'leap': {
      const s = Math.sin(Math.PI * u);
      return {
        x: lerp(g.home.x, target.x, easeOut(u)),
        y: lerp(g.home.y, target.y, u) - s * LEAP_ARC,
        angle: lerp(-34, 14, u),
        sx: 1 + 0.16 * s,
        sy: 1 - 0.1 * s,
      };
    }
    case 'slash': {
      switch (outcome) {
        case 'landed':
          return {
            x: target.x + Math.sin(u * 40) * 2 * (1 - u),
            y: target.y + Math.cos(u * 34) * 2 * (1 - u),
            angle: 16 + Math.sin(u * Math.PI * 3) * 9,
            sx: 1,
            sy: 1,
          };
        case 'dodged': {
          const over = overshootPoint(g);
          return {
            x: lerp(target.x, over.x, easeOut(u)),
            y: lerp(target.y, over.y, easeIn(u)),
            angle: lerp(14, 4, u),
            sx: 1.08,
            sy: 0.96,
          };
        }
        default:
          // Squashed against the barrier, trembling.
          return {
            x: target.x + Math.sin(u * 50) * 2.2,
            y: target.y,
            angle: 6,
            sx: 0.82 + 0.1 * u,
            sy: 1.12 - 0.1 * u,
          };
      }
    }
    case 'react': {
      switch (outcome) {
        case 'landed':
          return {
            x: target.x,
            y: target.y - Math.sin(Math.PI * u) * 6,
            angle: lerp(16, -10, u),
            sx: 1,
            sy: 1,
          };
        case 'dodged': {
          const over = overshootPoint(g);
          return {
            x: over.x + g.dir * easeOut(u) * SKID_EXTRA,
            y: over.y,
            angle: 0,
            sx: lerp(1.22, 1, u),
            sy: lerp(0.84, 1, u),
          };
        }
        case 'countered': {
          const back = lerp(target.x, g.home.x, 0.45);
          return {
            x: lerp(target.x, back, easeOut(u)),
            y: lerp(target.y, g.home.y, u) - Math.sin(Math.PI * u) * 34,
            angle: Math.sin(u * Math.PI * 2) * -22,
            sx: 1,
            sy: 1,
          };
        }
        case 'reflected': {
          const back = lerp(target.x, g.home.x, 0.7);
          return {
            x: lerp(target.x, back, easeOut(u)),
            y: lerp(target.y, g.home.y, u) - Math.sin(Math.PI * u) * 46,
            angle: -u * 540,
            sx: 1,
            sy: 1,
          };
        }
      }
    }
  }
}

/** The pose the awaited part ends on (where the background hop home starts). */
export function pawEndPose(outcome: SlashOutcome, g: PawGeom): PawPose {
  return pawPose(outcome, g, 1);
}

/** Background hop from wherever the cat ended to its owner's side (u: 0..1). */
export function returnPose(from: PawPose, home: Vec, u: number, arc = 44): PawPose {
  const e = easeOut(clamp01(u));
  const land = clamp01((u - 0.82) / 0.18);
  return {
    x: lerp(from.x, home.x, e),
    y: lerp(from.y, home.y, e) - Math.sin(Math.PI * clamp01(u)) * arc,
    angle: lerp(from.angle % 360, 0, e),
    sx: lerp(from.sx, 1, e) * (1 + 0.1 * Math.sin(Math.PI * land)),
    sy: lerp(from.sy, 1, e) * (1 - 0.1 * Math.sin(Math.PI * land)),
  };
}

// ------------------------------------------------------------------ claw strokes

export interface SlashStroke {
  from: Vec;
  to: Vec;
  /** Start of this stroke within the slash phase (0..1). */
  delay: number;
  width: number;
}

const STROKE_DRAW = 0.3;
const STROKE_FADE = 0.45;

/**
 * Three parallel diagonal strokes across the face, upper-outside to lower-inside, mirrored for a
 * right-hand attacker so they always rake across the victim's face the way the cat is facing.
 */
export function slashStrokes(face: Vec, dir: 1 | -1): SlashStroke[] {
  return [0, 1, 2].map((i) => {
    const x0 = -24 + i * 22;
    return {
      from: { x: face.x + dir * x0, y: face.y - 38 },
      to: { x: face.x + dir * (x0 + 24), y: face.y + 38 },
      delay: i * 0.26,
      width: 7 - i * 0.6,
    };
  });
}

/** How much of a stroke is drawn, and how visible it is, at slash-phase progress u. */
export function strokeProgress(delay: number, u: number): { draw: number; alpha: number } {
  const draw = clamp01((u - delay) / STROKE_DRAW);
  const fade = clamp01((u - delay - STROKE_DRAW) / STROKE_FADE);
  return { draw, alpha: draw <= 0 ? 0 : 1 - fade };
}

/** The slash's overall visual intensity differs a little by outcome (misses get no claws). */
export function slashDrawsClaws(outcome: SlashOutcome): boolean {
  return outcome === 'landed';
}

/** Normalises the event's optional slash field. Events from older matches carry none. */
export function slashOutcomeOf(
  slash: 'landed' | 'dodged' | 'countered' | 'reflected' | undefined,
): SlashOutcome | null {
  return slash ?? null;
}

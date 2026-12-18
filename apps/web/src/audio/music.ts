/**
 * Procedural background music (original, generated in code; no recordings). A small
 * look-ahead step sequencer plays looping per-scene patterns through Web Audio.
 * Pure helpers (track choice, timing maths, note parsing) are exported for tests.
 */
import type { ArenaId } from '@golu/combat-engine';

export type Scene = 'menu' | 'select' | 'battle' | 'result';
export interface SceneOptions {
  arenaId?: ArenaId | null;
  lowHp?: boolean;
  /** Result scene: which stinger to play (defaults to victory). */
  outcome?: 'victory' | 'defeat';
}

export type TrackId =
  | 'menu'
  | 'select'
  | 'battle_moonlit_plains'
  | 'battle_volcanic_crater'
  | 'battle_frozen_tundra'
  | 'battle_haunted_forest'
  | 'battle_storm_temple'
  | 'battle_royal_palace'
  | 'battle_sunken_shrine'
  | 'stinger_victory'
  | 'stinger_defeat';

export function trackFor(scene: Scene, opts: SceneOptions = {}): TrackId {
  switch (scene) {
    case 'menu':
      return 'menu';
    case 'select':
      return 'select';
    case 'battle':
      return `battle_${opts.arenaId ?? 'moonlit_plains'}`;
    case 'result':
      return opts.outcome === 'defeat' ? 'stinger_defeat' : 'stinger_victory';
  }
}

/** Maps an app screen name to its music scene (lobby, history, settings and login share the menu theme). */
export function sceneOfScreen(screen: string): Scene {
  if (screen === 'select' || screen === 'battle' || screen === 'result') return screen;
  return 'menu';
}

/** Tension layer applies in battle only. */
export function tensionActive(scene: Scene, lowHp: boolean | undefined): boolean {
  return scene === 'battle' && lowHp === true;
}

// ---------- timing maths ----------
export const STEPS_PER_BEAT = 4;
export const SCHEDULE_AHEAD_S = 0.14;
export const TICK_MS = 30;

export function stepSeconds(bpm: number): number {
  return 60 / Math.max(1, bpm) / STEPS_PER_BEAT;
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface StepCursor {
  step: number;
  time: number;
}

/**
 * Collects every step whose start time falls before `now + ahead`. When the cursor has fallen
 * behind the clock (tab was throttled) it is snapped forward so notes never pile up.
 */
export function collectSteps(
  cursor: StepCursor,
  now: number,
  ahead: number,
  stepSec: number,
  totalSteps: number,
  loop: boolean,
): { due: StepCursor[]; cursor: StepCursor; ended: boolean } {
  let { step, time } = cursor;
  if (time < now - 0.05) time = now + 0.02;
  const due: StepCursor[] = [];
  let ended = false;
  while (time < now + ahead) {
    if (step >= totalSteps) {
      if (!loop) {
        ended = true;
        break;
      }
      step = 0;
    }
    due.push({ step, time });
    step += 1;
    time += stepSec;
  }
  return { due, cursor: { step, time }, ended };
}

const NOTE_BASE: Readonly<Record<string, number>> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** Parses 'a2 . c#3 eb3' into midi numbers (null for rests). Throws on a bad token. */
export function parseNotes(src: string): Array<number | null> {
  return src
    .trim()
    .split(/\s+/)
    .map((tok) => {
      if (tok === '.' || tok === '-') return null;
      const m = /^([a-g])([#b]?)(-?\d)$/.exec(tok);
      if (!m) throw new Error(`bad note ${tok}`);
      const [, letter = 'c', acc = '', oct = '4'] = m;
      return (
        12 * (Number(oct) + 1) + (NOTE_BASE[letter] ?? 0) + (acc === '#' ? 1 : acc === 'b' ? -1 : 0)
      );
    });
}

/** '#...#...' style drum pattern to booleans. */
export function parseHits(src: string): boolean[] {
  return Array.from(src.replace(/\s+/g, ''), (c) => c === 'x' || c === '#');
}

// ---------- track data ----------
export type DrumKind = 'kick' | 'snare' | 'hat' | 'thunder';
export type ToneWave = 'sine' | 'triangle' | 'square' | 'sawtooth';
export interface ToneVoice {
  kind: 'tone';
  wave: ToneWave;
  gain: number;
  notes: Array<number | null>;
  /** Note length in steps. */
  dur: number;
  /** Extra detuned copies in cents (haunted organ, pads). */
  detune?: number[];
  lowpass?: number;
  /** Send to the track echo (sunken pluck, frozen bells). */
  echo?: boolean;
  /** Add an inharmonic partial (bells). */
  bell?: boolean;
  /** Slow attack in seconds (pads). */
  attack?: number;
}
export interface DrumVoice {
  kind: 'drum';
  drum: DrumKind;
  gain: number;
  hits: boolean[];
}
export type Voice = ToneVoice | DrumVoice;

export interface TrackDef {
  id: TrackId;
  bpm: number;
  steps: number;
  loop: boolean;
  voices: Voice[];
  /** Layer added when a player is under 30 HP. */
  tension?: Voice[];
  echoSeconds?: number;
}

const tone = (
  wave: ToneWave,
  gain: number,
  notes: string,
  dur: number,
  extra: Partial<ToneVoice> = {},
): ToneVoice => ({ kind: 'tone', wave, gain, notes: parseNotes(notes), dur, ...extra });
const drum = (d: DrumKind, gain: number, hits: string): DrumVoice => ({
  kind: 'drum',
  drum: d,
  gain,
  hits: parseHits(hits),
});

/** Shared tension layer: a heartbeat plus a dissonant minor-second drone. */
const TENSION: Voice[] = [
  drum('kick', 0.9, 'x.x.............'),
  tone('sawtooth', 0.07, 'e2 . . . . . . . . . . . . . . .', 16, { lowpass: 400 }),
  tone('sawtooth', 0.06, 'f2 . . . . . . . . . . . . . . .', 16, { lowpass: 400 }),
];

const TRACKS: Readonly<Record<TrackId, TrackDef>> = {
  menu: {
    id: 'menu',
    bpm: 84,
    steps: 64,
    loop: true,
    voices: [
      tone(
        'triangle',
        0.16,
        'a3 . . . . . e3 . . . . . c4 . . . g3 . . . . . d3 . . . . . b3 . . .',
        3,
      ),
      tone('sine', 0.1, 'a4 c5 e5 c5 a4 c5 e5 c5 g4 b4 d5 b4 g4 b4 d5 b4', 2, { echo: true }),
      tone(
        'triangle',
        0.12,
        'a2 . . . . . . . . . . . . . . . g2 . . . . . . . . . . . . . . .',
        14,
      ),
    ],
    echoSeconds: 0.36,
  },
  select: {
    id: 'select',
    bpm: 100,
    steps: 64,
    loop: true,
    voices: [
      drum('kick', 0.5, 'x...x...x...x...'),
      drum('hat', 0.25, '..x...x...x...x.'),
      tone(
        'square',
        0.07,
        'd3 . f3 . a3 . f3 . d3 . g3 . bb3 . g3 . c3 . e3 . g3 . e3 . a2 . c3 . e3 . . .',
        2,
        {
          lowpass: 1800,
        },
      ),
      tone('triangle', 0.14, 'd4 . . f4 . . a4 . . g4 . . f4 . . .', 3),
    ],
  },
  battle_moonlit_plains: {
    id: 'battle_moonlit_plains',
    bpm: 96,
    steps: 64,
    loop: true,
    voices: [
      drum('kick', 0.55, 'x.....x.x.......'),
      drum('hat', 0.2, '..x...x...x...x.'),
      tone(
        'triangle',
        0.18,
        'a2 . . . a2 . . . f2 . . . g2 . . . a2 . . . a2 . . . e2 . . . g2 . . .',
        4,
      ),
      tone(
        'sine',
        0.12,
        'e4 . g4 . a4 . g4 . e4 . d4 . c4 . . . d4 . e4 . g4 . e4 . d4 . . . . . . .',
        3,
        {
          echo: true,
        },
      ),
    ],
    tension: TENSION,
    echoSeconds: 0.3,
  },
  battle_volcanic_crater: {
    id: 'battle_volcanic_crater',
    bpm: 128,
    steps: 64,
    loop: true,
    voices: [
      drum('kick', 0.9, 'x...x...x..xx...'),
      drum('snare', 0.45, '....x.......x...'),
      drum('hat', 0.18, 'x.x.x.x.x.x.x.xx'),
      tone(
        'sawtooth',
        0.14,
        'e2 e2 . e2 g2 . e2 . d2 d2 . d2 f2 . d2 . c2 c2 . c2 e2 . c2 . d2 d2 . f2 e2 . . .',
        2,
        {
          lowpass: 700,
        },
      ),
      tone(
        'square',
        0.07,
        'e4 . . g4 . . b4 . a4 . . g4 . . e4 . d4 . . f4 . . a4 . g4 . . f4 . . d4 .',
        3,
        {
          lowpass: 2200,
        },
      ),
    ],
    tension: TENSION,
  },
  battle_frozen_tundra: {
    id: 'battle_frozen_tundra',
    bpm: 72,
    steps: 64,
    loop: true,
    voices: [
      tone('sine', 0.17, 'e5 . . . . . . . b5 . . . . . . . g5 . . . . . . . d5 . . . . . . .', 8, {
        bell: true,
        echo: true,
      }),
      tone(
        'triangle',
        0.1,
        'e3 . . . . . . . . . . . . . . . c3 . . . . . . . . . . . . . . .',
        16,
        {
          detune: [-7, 7],
          attack: 0.6,
          lowpass: 900,
        },
      ),
      tone('sine', 0.08, 'b4 . . . . . . . . . . . g4 . . . . . . . . . . . . . . . . . . .', 6, {
        bell: true,
        echo: true,
      }),
    ],
    tension: TENSION,
    echoSeconds: 0.5,
  },
  battle_haunted_forest: {
    id: 'battle_haunted_forest',
    bpm: 66,
    steps: 64,
    loop: true,
    voices: [
      tone(
        'sawtooth',
        0.09,
        'd3 . . . . . . . . . . . . . . . bb2 . . . . . . . . . . . . . . .',
        16,
        {
          detune: [-18, 0, 17],
          lowpass: 900,
          attack: 0.5,
        },
      ),
      tone(
        'square',
        0.05,
        'a4 . . . . . . . . . . . g#4 . . . . . . . . . . . . . . . . . . .',
        12,
        {
          detune: [-25, 22],
          lowpass: 1400,
          attack: 0.4,
        },
      ),
      drum('kick', 0.35, 'x...............x.x.............'),
    ],
    tension: TENSION,
  },
  battle_storm_temple: {
    id: 'battle_storm_temple',
    bpm: 140,
    steps: 64,
    loop: true,
    voices: [
      tone(
        'sawtooth',
        0.1,
        'a3 c4 e4 a4 e4 c4 a3 c4 g3 b3 d4 g4 d4 b3 g3 b3 f3 a3 c4 f4 c4 a3 f3 a3 e3 g#3 b3 e4 b3 g#3 e3 g#3',
        1,
        {
          lowpass: 2600,
        },
      ),
      drum('kick', 0.7, 'x...x...x...x...'),
      drum('snare', 0.3, '....x.......x..x'),
      drum('hat', 0.14, 'xxxxxxxxxxxxxxxx'),
      drum('thunder', 0.7, 'x' + '.'.repeat(63)),
    ],
    tension: TENSION,
  },
  battle_royal_palace: {
    id: 'battle_royal_palace',
    bpm: 108,
    steps: 64,
    loop: true,
    voices: [
      tone(
        'square',
        0.1,
        'c4 . c4 . e4 . g4 . . . g4 . e4 . c4 . d4 . d4 . f4 . a4 . . . a4 . f4 . d4 .',
        2,
        {
          lowpass: 2400,
        },
      ),
      tone(
        'square',
        0.07,
        'c3 . . . g3 . . . c3 . . . g3 . . . d3 . . . a3 . . . d3 . . . a3 . . .',
        3,
        {
          lowpass: 1500,
        },
      ),
      drum('kick', 0.6, 'x...x...x...x...'),
      drum('snare', 0.3, '....x.......x.x.'),
    ],
    tension: TENSION,
  },
  battle_sunken_shrine: {
    id: 'battle_sunken_shrine',
    bpm: 88,
    steps: 64,
    loop: true,
    voices: [
      tone(
        'triangle',
        0.16,
        'a4 . e5 . c5 . . . g4 . d5 . b4 . . . f4 . c5 . a4 . . . e4 . b4 . g#4 . . .',
        2,
        {
          echo: true,
          lowpass: 2000,
        },
      ),
      tone('sine', 0.14, 'a2 . . . . . . . . . . . . . . . f2 . . . . . . . . . . . . . . .', 14),
      drum('kick', 0.35, 'x.......x.......'),
    ],
    tension: TENSION,
    echoSeconds: 0.42,
  },
  stinger_victory: {
    id: 'stinger_victory',
    bpm: 120,
    steps: 32,
    loop: false,
    voices: [
      tone(
        'square',
        0.14,
        'c4 . e4 . g4 . c5 . . . . . e5 . . . . . . . . . . . . . . . . . . .',
        3,
        {
          lowpass: 3000,
        },
      ),
      tone(
        'triangle',
        0.14,
        'c3 . . . . . . . . . . . c3 . . . . . . . . . . . . . . . . . . .',
        14,
      ),
      drum('kick', 0.6, 'x...x...x...x...'),
    ],
  },
  stinger_defeat: {
    id: 'stinger_defeat',
    bpm: 70,
    steps: 32,
    loop: false,
    voices: [
      tone(
        'triangle',
        0.18,
        'e4 . . . d4 . . . c4 . . . a3 . . . . . . . . . . . . . . . . . . .',
        4,
        {
          lowpass: 1500,
        },
      ),
      tone(
        'sawtooth',
        0.08,
        'a2 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .',
        28,
        {
          lowpass: 500,
          attack: 0.5,
        },
      ),
    ],
  },
};

export function getTrack(id: TrackId): TrackDef {
  return TRACKS[id];
}
export const TRACK_IDS = Object.keys(TRACKS) as TrackId[];

// ---------- playback ----------
export interface MusicEnv {
  ctx: AudioContext;
  noise: AudioBuffer;
}

function ramp(param: AudioParam, value: number, now: number, timeConstant: number): void {
  try {
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, timeConstant);
  } catch {
    param.value = value;
  }
}
export { ramp as rampParam };

/** One playing track: owns its gain node and look-ahead cursor. */
export class TrackPlayer {
  readonly out: GainNode;
  private readonly echoIn: GainNode | null;
  private cursor: StepCursor;
  private readonly def: TrackDef;
  private readonly tensionGain: GainNode;
  private tensionOn = false;
  ended = false;
  private readonly stepSec: number;

  constructor(
    private readonly env: MusicEnv,
    id: TrackId,
    dest: AudioNode,
    startAt: number,
  ) {
    this.def = getTrack(id);
    this.stepSec = stepSeconds(this.def.bpm);
    this.cursor = { step: 0, time: startAt };
    const { ctx } = env;
    this.out = ctx.createGain();
    this.out.gain.value = 0.0001;
    this.out.connect(dest);
    this.tensionGain = ctx.createGain();
    this.tensionGain.gain.value = 0;
    this.tensionGain.connect(this.out);
    this.echoIn = null;
    if (this.def.echoSeconds !== undefined && typeof ctx.createDelay === 'function') {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = this.def.echoSeconds;
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const wet = ctx.createGain();
      wet.gain.value = 0.6;
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(this.out);
      this.echoIn = ctx.createGain();
      this.echoIn.connect(delay);
    }
  }

  setTension(on: boolean): void {
    this.tensionOn = on;
    ramp(this.tensionGain.gain, on ? 1 : 0, this.env.ctx.currentTime, 0.4);
  }

  /** Schedule all steps due inside the look-ahead window. */
  tick(): void {
    if (this.ended) return;
    const { ctx } = this.env;
    const r = collectSteps(
      this.cursor,
      ctx.currentTime,
      SCHEDULE_AHEAD_S,
      this.stepSec,
      this.def.steps,
      this.def.loop,
    );
    this.cursor = r.cursor;
    for (const d of r.due) {
      for (const v of this.def.voices) this.hit(v, d, this.out, false);
      for (const v of this.def.tension ?? []) this.hit(v, d, this.tensionGain, true);
    }
    if (r.ended) this.ended = true;
  }

  /** Re-anchor after the tab was hidden. */
  resync(): void {
    this.cursor = { step: this.cursor.step, time: this.env.ctx.currentTime + 0.05 };
  }

  private hit(v: Voice, at: StepCursor, dest: AudioNode, isTension: boolean): void {
    // Tension layers only sound while on (the gain ramp handles the fade).
    if (isTension && !this.tensionOn) return;
    if (v.kind === 'drum') {
      if (v.hits[at.step % v.hits.length]) this.drumHit(v, at.time, dest);
      return;
    }
    const note = v.notes[at.step % v.notes.length];
    if (note === null || note === undefined) return;
    this.toneHit(v, note, at.time, dest);
  }

  private toneHit(v: ToneVoice, midi: number, time: number, dest: AudioNode): void {
    const { ctx } = this.env;
    const dur = Math.max(0.05, v.dur * this.stepSec);
    const g = ctx.createGain();
    const peak = Math.max(0.0002, v.gain);
    const attack = v.attack ?? 0.012;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    let head: AudioNode = g;
    if (v.lowpass !== undefined) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(v.lowpass, time);
      f.connect(g);
      head = f;
    }
    g.connect(dest);
    if (v.echo && this.echoIn) g.connect(this.echoIn);
    const hz = midiToHz(midi);
    const partials: Array<{ ratio: number; amp: number }> = [{ ratio: 1, amp: 1 }];
    if (v.bell) partials.push({ ratio: 2.76, amp: 0.35 });
    const detunes = v.detune ?? [0];
    for (const p of partials) {
      for (const cents of detunes) {
        const osc = ctx.createOscillator();
        osc.type = v.wave;
        osc.frequency.setValueAtTime(hz * p.ratio, time);
        osc.detune.setValueAtTime(cents, time);
        const pg = ctx.createGain();
        pg.gain.value = p.amp / detunes.length;
        osc.connect(pg);
        pg.connect(head);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      }
    }
  }

  private drumHit(v: DrumVoice, time: number, dest: AudioNode): void {
    const { ctx, noise } = this.env;
    const g = ctx.createGain();
    g.connect(dest);
    const env = (peak: number, dur: number): void => {
      g.gain.setValueAtTime(Math.max(0.0002, peak), time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    };
    const noiseSrc = (type: BiquadFilterType, from: number, to: number, dur: number): void => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(from, time);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, to), time + dur);
      src.connect(f);
      f.connect(g);
      src.start(time);
      src.stop(time + dur + 0.02);
    };
    const sine = (from: number, to: number, dur: number): void => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(from, time);
      osc.frequency.exponentialRampToValueAtTime(to, time + dur);
      osc.connect(g);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    };
    switch (v.drum) {
      case 'kick':
        env(v.gain, 0.2);
        sine(150, 42, 0.18);
        break;
      case 'snare':
        env(v.gain, 0.16);
        noiseSrc('bandpass', 2200, 1200, 0.15);
        break;
      case 'hat':
        env(v.gain, 0.05);
        noiseSrc('highpass', 7500, 7500, 0.04);
        break;
      case 'thunder':
        env(v.gain, 1.6);
        noiseSrc('lowpass', 220, 50, 1.5);
        break;
    }
  }

  stop(): void {
    this.ended = true;
  }
  isTensionOn(): boolean {
    return this.tensionOn;
  }
  dispose(): void {
    this.ended = true;
    try {
      this.out.disconnect();
    } catch {
      /* already gone */
    }
  }
}

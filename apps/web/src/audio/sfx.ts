/** Original sound effects synthesised with the Web Audio API (no bundled recordings). */
export const SFX_IDS = [
  'hit',
  'shield',
  'dodge',
  'counter',
  'billi',
  'coins',
  'banka',
  'heal',
  'cast',
  'lock',
  'ui_click',
  'ui_pop',
  'card_select',
  'card_lock',
  'opponent_lock',
  'card_flip',
  'round_start',
  'victory',
  'defeat',
  'banner',
  'impact_fire',
  'impact_water',
  'impact_ice',
  'impact_lightning',
  'impact_shadow',
  'impact_earth',
  // rules 2.0.0
  'prediction_correct',
  'prediction_wrong',
  'decoy_puff',
  'fake_ultimate_fizzle',
  'spell_reflect',
  'passive_proc',
  'event_mana_storm',
  'event_healing_spring',
  'event_magical_eclipse',
  'event_elemental_surge',
  'event_chaos_round',
  'ult_inferno',
  'ult_absolute_zero',
  'ult_thunder_god',
  'ult_deaths_embrace',
  'ult_titans_bulwark',
  'ult_shadow_feint',
  'cat_meow',
  'cat_hiss',
  'cat_purr',
  'dialogue_blip',
  // rules 2.1.0
  'hazard_warning',
  'hazard_eruption',
  'hazard_blizzard',
  'hazard_spirits',
  'hazard_lightning',
  'hazard_decree',
  'hazard_tide',
  'combo_overload',
  'combo_shatter',
  'combo_steam',
  'sudden_death',
  'timer_tick',
  'hesitate_fizzle',
] as const;
export type SfxId = (typeof SFX_IDS)[number];

interface Tone {
  type: OscillatorType;
  from: number;
  to: number;
  start: number;
  dur: number;
  gain: number;
  /** Crescendo (gain rises toward the end) instead of a plain decay. */
  swell?: boolean;
}
interface Noise {
  start: number;
  dur: number;
  gain: number;
  /** Filter cutoff sweep in Hz. */
  filterFrom: number;
  filterTo: number;
  filterType: BiquadFilterType;
  swell?: boolean;
}
export interface SfxRecipe {
  tones: Tone[];
  noises: Noise[];
}

const t = (
  type: OscillatorType,
  from: number,
  to: number,
  start: number,
  dur: number,
  gain = 0.5,
): Tone => ({ type, from, to, start, dur, gain });

export const SFX_RECIPES: Readonly<Record<SfxId, SfxRecipe>> = {
  hit: {
    tones: [t('sine', 180, 55, 0, 0.18, 0.7)],
    noises: [
      { start: 0, dur: 0.12, gain: 0.5, filterFrom: 3000, filterTo: 400, filterType: 'lowpass' },
    ],
  },
  shield: {
    tones: [t('triangle', 520, 880, 0, 0.25, 0.4), t('sine', 780, 1320, 0.05, 0.3, 0.25)],
    noises: [],
  },
  dodge: {
    tones: [],
    noises: [
      { start: 0, dur: 0.28, gain: 0.45, filterFrom: 600, filterTo: 5200, filterType: 'bandpass' },
    ],
  },
  counter: {
    tones: [t('square', 420, 110, 0, 0.22, 0.3), t('sawtooth', 900, 200, 0.02, 0.18, 0.2)],
    noises: [
      { start: 0, dur: 0.1, gain: 0.3, filterFrom: 6000, filterTo: 1000, filterType: 'highpass' },
    ],
  },
  billi: {
    // a playful "meow-ish" chirp: rising then falling glide
    tones: [t('triangle', 520, 1050, 0, 0.16, 0.45), t('triangle', 1050, 640, 0.16, 0.22, 0.4)],
    noises: [],
  },
  coins: {
    tones: [
      t('sine', 1320, 1320, 0, 0.09, 0.35),
      t('sine', 1760, 1760, 0.08, 0.09, 0.35),
      t('sine', 2230, 2230, 0.16, 0.14, 0.35),
    ],
    noises: [],
  },
  banka: {
    // rising charge (0 - 2.8s), then a huge boom with a rumbling tail
    tones: [
      { ...t('sawtooth', 50, 640, 0, 2.8, 0.3), swell: true },
      { ...t('square', 110, 1500, 0.2, 2.6, 0.12), swell: true },
      t('sine', 130, 22, 2.9, 1.3, 1),
      t('sawtooth', 220, 30, 2.9, 0.8, 0.3),
      t('triangle', 70, 20, 3.0, 1.5, 0.5),
    ],
    noises: [
      {
        start: 0,
        dur: 2.8,
        gain: 0.35,
        filterFrom: 300,
        filterTo: 6500,
        filterType: 'bandpass',
        swell: true,
      },
      { start: 2.9, dur: 1.1, gain: 0.8, filterFrom: 3500, filterTo: 90, filterType: 'lowpass' },
    ],
  },
  heal: {
    tones: [t('sine', 520, 520, 0, 0.12, 0.3), t('sine', 780, 780, 0.1, 0.2, 0.3)],
    noises: [],
  },
  cast: {
    tones: [t('triangle', 300, 600, 0, 0.14, 0.25)],
    noises: [],
  },
  lock: {
    tones: [t('square', 660, 660, 0, 0.05, 0.2), t('square', 990, 990, 0.05, 0.07, 0.2)],
    noises: [],
  },
  ui_click: {
    tones: [t('square', 520, 380, 0, 0.05, 0.22), t('triangle', 1040, 760, 0, 0.04, 0.12)],
    noises: [],
  },
  ui_pop: {
    tones: [t('sine', 300, 760, 0, 0.12, 0.4), t('triangle', 900, 1250, 0.05, 0.08, 0.15)],
    noises: [],
  },
  card_select: {
    tones: [t('triangle', 380, 880, 0, 0.14, 0.25)],
    noises: [
      { start: 0, dur: 0.16, gain: 0.18, filterFrom: 800, filterTo: 4200, filterType: 'bandpass' },
    ],
  },
  card_lock: {
    // a heavy stamp: thunk plus a bright click
    tones: [t('sine', 210, 48, 0, 0.22, 0.85), t('square', 880, 660, 0.02, 0.06, 0.2)],
    noises: [
      { start: 0, dur: 0.09, gain: 0.5, filterFrom: 2600, filterTo: 300, filterType: 'lowpass' },
    ],
  },
  opponent_lock: {
    tones: [
      t('sine', 880, 880, 0, 0.12, 0.3),
      t('sine', 1175, 1175, 0.1, 0.14, 0.3),
      t('sine', 1568, 1568, 0.2, 0.3, 0.25),
    ],
    noises: [],
  },
  card_flip: {
    tones: [t('triangle', 260, 640, 0, 0.12, 0.2), t('triangle', 700, 300, 0.2, 0.12, 0.2)],
    noises: [
      { start: 0, dur: 0.14, gain: 0.3, filterFrom: 1500, filterTo: 6000, filterType: 'bandpass' },
      {
        start: 0.2,
        dur: 0.14,
        gain: 0.3,
        filterFrom: 6000,
        filterTo: 1500,
        filterType: 'bandpass',
      },
    ],
  },
  round_start: {
    // two war-drum hits
    tones: [
      t('sine', 150, 55, 0, 0.3, 0.9),
      t('sine', 190, 60, 0.28, 0.4, 1),
      t('triangle', 440, 440, 0.3, 0.2, 0.15),
    ],
    noises: [
      { start: 0, dur: 0.07, gain: 0.35, filterFrom: 2000, filterTo: 300, filterType: 'lowpass' },
      { start: 0.28, dur: 0.1, gain: 0.45, filterFrom: 2400, filterTo: 250, filterType: 'lowpass' },
    ],
  },
  victory: {
    tones: [
      t('triangle', 523, 523, 0, 0.18, 0.4),
      t('triangle', 659, 659, 0.16, 0.18, 0.4),
      t('triangle', 784, 784, 0.32, 0.18, 0.4),
      t('triangle', 1047, 1047, 0.48, 0.6, 0.45),
      t('sine', 1568, 1568, 0.5, 0.6, 0.2),
    ],
    noises: [],
  },
  defeat: {
    tones: [
      t('triangle', 392, 392, 0, 0.25, 0.35),
      t('triangle', 330, 330, 0.24, 0.25, 0.35),
      t('triangle', 262, 262, 0.48, 0.25, 0.35),
      t('sawtooth', 196, 90, 0.72, 0.8, 0.28),
    ],
    noises: [],
  },
  banner: {
    tones: [t('sine', 140, 45, 0, 0.25, 0.7), t('square', 440, 660, 0, 0.1, 0.12)],
    noises: [
      { start: 0, dur: 0.18, gain: 0.3, filterFrom: 5000, filterTo: 500, filterType: 'bandpass' },
    ],
  },
  impact_fire: {
    tones: [t('sine', 160, 45, 0, 0.3, 0.75), t('sawtooth', 380, 70, 0, 0.22, 0.2)],
    noises: [
      { start: 0, dur: 0.3, gain: 0.55, filterFrom: 4200, filterTo: 250, filterType: 'lowpass' },
    ],
  },
  impact_water: {
    tones: [t('sine', 420, 140, 0, 0.18, 0.4), t('sine', 900, 400, 0.04, 0.12, 0.2)],
    noises: [
      { start: 0, dur: 0.25, gain: 0.5, filterFrom: 900, filterTo: 3800, filterType: 'bandpass' },
    ],
  },
  impact_ice: {
    tones: [t('triangle', 2400, 1200, 0, 0.14, 0.3), t('sine', 160, 60, 0, 0.14, 0.45)],
    noises: [
      { start: 0, dur: 0.2, gain: 0.45, filterFrom: 7000, filterTo: 2500, filterType: 'highpass' },
    ],
  },
  impact_lightning: {
    tones: [t('sawtooth', 1800, 90, 0, 0.16, 0.35), t('sine', 120, 40, 0.02, 0.3, 0.65)],
    noises: [
      { start: 0, dur: 0.24, gain: 0.7, filterFrom: 8000, filterTo: 600, filterType: 'highpass' },
    ],
  },
  impact_shadow: {
    tones: [t('sine', 200, 50, 0, 0.35, 0.6), t('sawtooth', 120, 40, 0.02, 0.35, 0.2)],
    noises: [
      { start: 0, dur: 0.35, gain: 0.3, filterFrom: 1200, filterTo: 150, filterType: 'lowpass' },
    ],
  },
  impact_earth: {
    tones: [t('sine', 110, 32, 0, 0.35, 0.95)],
    noises: [
      { start: 0, dur: 0.3, gain: 0.7, filterFrom: 1800, filterTo: 120, filterType: 'lowpass' },
    ],
  },

  prediction_correct: {
    tones: [
      t('triangle', 784, 784, 0, 0.1, 0.35),
      t('triangle', 1175, 1175, 0.09, 0.1, 0.35),
      t('sine', 1568, 1568, 0.18, 0.35, 0.3),
      t('sine', 2349, 2349, 0.2, 0.3, 0.12),
    ],
    noises: [],
  },
  prediction_wrong: {
    tones: [t('sawtooth', 300, 120, 0, 0.3, 0.3), t('square', 150, 90, 0.05, 0.25, 0.15)],
    noises: [],
  },
  decoy_puff: {
    tones: [t('sine', 700, 220, 0, 0.18, 0.3)],
    noises: [
      { start: 0, dur: 0.35, gain: 0.5, filterFrom: 5000, filterTo: 400, filterType: 'lowpass' },
    ],
  },
  fake_ultimate_fizzle: {
    // a charge that rises, then sputters out
    tones: [
      { ...t('sawtooth', 120, 700, 0, 0.5, 0.25), swell: true },
      t('square', 500, 40, 0.5, 0.4, 0.25),
    ],
    noises: [
      {
        start: 0.5,
        dur: 0.35,
        gain: 0.35,
        filterFrom: 4000,
        filterTo: 200,
        filterType: 'bandpass',
      },
    ],
  },
  spell_reflect: {
    tones: [t('triangle', 1800, 900, 0, 0.12, 0.35), t('sine', 700, 1900, 0.1, 0.2, 0.3)],
    noises: [
      { start: 0, dur: 0.1, gain: 0.3, filterFrom: 7000, filterTo: 2500, filterType: 'highpass' },
    ],
  },
  passive_proc: {
    tones: [t('sine', 988, 988, 0, 0.08, 0.25), t('sine', 1319, 1319, 0.07, 0.18, 0.22)],
    noises: [],
  },
  event_mana_storm: {
    tones: [t('sawtooth', 200, 900, 0, 0.7, 0.2), t('sine', 90, 50, 0, 0.5, 0.6)],
    noises: [
      { start: 0, dur: 0.8, gain: 0.4, filterFrom: 500, filterTo: 6000, filterType: 'bandpass' },
    ],
  },
  event_healing_spring: {
    tones: [
      t('sine', 523, 523, 0, 0.25, 0.28),
      t('sine', 659, 659, 0.12, 0.25, 0.28),
      t('sine', 784, 784, 0.24, 0.25, 0.28),
      t('sine', 1047, 1047, 0.36, 0.5, 0.28),
    ],
    noises: [],
  },
  event_magical_eclipse: {
    tones: [
      { ...t('sine', 70, 40, 0, 0.9, 0.7), swell: true },
      t('sawtooth', 110, 55, 0.1, 0.8, 0.15),
    ],
    noises: [
      { start: 0.2, dur: 0.7, gain: 0.25, filterFrom: 800, filterTo: 120, filterType: 'lowpass' },
    ],
  },
  event_elemental_surge: {
    tones: [t('square', 220, 880, 0, 0.45, 0.2), t('sine', 110, 55, 0.3, 0.4, 0.6)],
    noises: [
      { start: 0, dur: 0.5, gain: 0.35, filterFrom: 1000, filterTo: 7000, filterType: 'bandpass' },
    ],
  },
  event_chaos_round: {
    tones: [
      t('square', 330, 660, 0, 0.1, 0.2),
      t('square', 880, 220, 0.1, 0.1, 0.2),
      t('square', 440, 990, 0.2, 0.1, 0.2),
      t('square', 1200, 150, 0.3, 0.15, 0.2),
    ],
    noises: [
      { start: 0, dur: 0.45, gain: 0.25, filterFrom: 3000, filterTo: 3000, filterType: 'bandpass' },
    ],
  },
  ult_inferno: {
    tones: [
      { ...t('sawtooth', 60, 500, 0, 1.2, 0.3), swell: true },
      t('sine', 120, 25, 1.2, 0.9, 1),
    ],
    noises: [
      {
        start: 0,
        dur: 1.2,
        gain: 0.35,
        filterFrom: 300,
        filterTo: 5000,
        filterType: 'bandpass',
        swell: true,
      },
      { start: 1.2, dur: 0.9, gain: 0.8, filterFrom: 4500, filterTo: 150, filterType: 'lowpass' },
    ],
  },
  ult_absolute_zero: {
    tones: [
      { ...t('triangle', 3000, 1500, 0, 1.1, 0.2), swell: true },
      t('sine', 140, 40, 1.1, 0.8, 0.8),
      t('triangle', 2600, 900, 1.1, 0.5, 0.3),
    ],
    noises: [
      { start: 1.1, dur: 0.7, gain: 0.5, filterFrom: 9000, filterTo: 2500, filterType: 'highpass' },
    ],
  },
  ult_thunder_god: {
    tones: [
      t('sawtooth', 2000, 80, 0, 0.2, 0.4),
      t('sine', 100, 30, 0.05, 1, 0.9),
      t('sawtooth', 2400, 100, 0.5, 0.15, 0.3),
    ],
    noises: [
      { start: 0, dur: 0.3, gain: 0.8, filterFrom: 9000, filterTo: 500, filterType: 'highpass' },
      { start: 0.1, dur: 1.2, gain: 0.5, filterFrom: 700, filterTo: 80, filterType: 'lowpass' },
    ],
  },
  ult_deaths_embrace: {
    tones: [
      { ...t('sawtooth', 90, 45, 0, 1.4, 0.3), swell: true },
      t('triangle', 440, 415, 0, 1.4, 0.15),
      t('sine', 60, 25, 1.4, 1, 0.8),
    ],
    noises: [
      { start: 0, dur: 1.4, gain: 0.25, filterFrom: 2000, filterTo: 200, filterType: 'lowpass' },
    ],
  },
  ult_titans_bulwark: {
    tones: [
      t('sine', 90, 30, 0, 0.5, 1),
      t('sine', 120, 35, 0.45, 0.6, 1),
      t('triangle', 330, 660, 0.5, 0.5, 0.25),
    ],
    noises: [
      { start: 0, dur: 0.4, gain: 0.6, filterFrom: 1500, filterTo: 100, filterType: 'lowpass' },
    ],
  },
  ult_shadow_feint: {
    tones: [t('sine', 900, 150, 0, 0.5, 0.3), t('triangle', 200, 600, 0.3, 0.3, 0.2)],
    noises: [
      { start: 0, dur: 0.6, gain: 0.3, filterFrom: 6000, filterTo: 300, filterType: 'bandpass' },
    ],
  },
  cat_meow: {
    tones: [
      t('triangle', 600, 1000, 0, 0.12, 0.4),
      t('triangle', 1000, 900, 0.12, 0.1, 0.35),
      t('triangle', 900, 480, 0.22, 0.28, 0.35),
      t('sine', 1800, 1400, 0.1, 0.25, 0.1),
    ],
    noises: [],
  },
  cat_hiss: {
    tones: [],
    noises: [
      { start: 0, dur: 0.55, gain: 0.5, filterFrom: 5000, filterTo: 8000, filterType: 'highpass' },
    ],
  },
  cat_purr: {
    // a low pulsing rumble: four fast amplitude bursts
    tones: [
      t('sawtooth', 28, 28, 0, 0.1, 0.5),
      t('sawtooth', 28, 28, 0.12, 0.1, 0.5),
      t('sawtooth', 28, 28, 0.24, 0.1, 0.5),
      t('sawtooth', 28, 28, 0.36, 0.1, 0.5),
      t('sawtooth', 28, 28, 0.48, 0.1, 0.5),
      t('sawtooth', 28, 28, 0.6, 0.1, 0.5),
    ],
    noises: [
      { start: 0, dur: 0.7, gain: 0.12, filterFrom: 250, filterTo: 180, filterType: 'lowpass' },
    ],
  },
  dialogue_blip: {
    tones: [t('square', 720, 760, 0, 0.05, 0.18), t('triangle', 1080, 1140, 0.04, 0.06, 0.12)],
    noises: [],
  },
  hazard_warning: {
    // low rumble swell with a two-note alarm
    tones: [
      { ...t('sawtooth', 50, 90, 0, 0.9, 0.35), swell: true },
      t('triangle', 440, 440, 0.1, 0.18, 0.25),
      t('triangle', 330, 330, 0.34, 0.22, 0.25),
    ],
    noises: [
      { start: 0, dur: 0.9, gain: 0.2, filterFrom: 300, filterTo: 700, filterType: 'lowpass' },
    ],
  },
  hazard_eruption: {
    tones: [t('sine', 110, 28, 0, 0.9, 1), t('sawtooth', 70, 35, 0.05, 0.7, 0.3)],
    noises: [
      { start: 0, dur: 0.25, gain: 0.8, filterFrom: 6000, filterTo: 400, filterType: 'highpass' },
      { start: 0.1, dur: 1.1, gain: 0.55, filterFrom: 900, filterTo: 90, filterType: 'lowpass' },
    ],
  },
  hazard_blizzard: {
    tones: [t('sine', 1400, 900, 0, 0.9, 0.08)],
    noises: [
      { start: 0, dur: 1.3, gain: 0.5, filterFrom: 900, filterTo: 3200, filterType: 'bandpass' },
      { start: 0.5, dur: 0.6, gain: 0.3, filterFrom: 7000, filterTo: 9000, filterType: 'highpass' },
    ],
  },
  hazard_spirits: {
    tones: [
      t('sine', 520, 300, 0, 0.9, 0.22),
      t('sine', 524, 296, 0, 0.9, 0.22),
      t('triangle', 260, 180, 0.2, 0.8, 0.15),
    ],
    noises: [
      { start: 0, dur: 0.9, gain: 0.18, filterFrom: 2500, filterTo: 500, filterType: 'bandpass' },
    ],
  },
  hazard_lightning: {
    tones: [t('sawtooth', 2400, 90, 0, 0.18, 0.5), t('sine', 80, 30, 0.12, 0.8, 1)],
    noises: [
      { start: 0, dur: 0.2, gain: 1, filterFrom: 9000, filterTo: 1200, filterType: 'highpass' },
      { start: 0.1, dur: 1, gain: 0.5, filterFrom: 600, filterTo: 80, filterType: 'lowpass' },
    ],
  },
  hazard_decree: {
    // two royal trumpet blasts, a fifth apart
    tones: [
      t('sawtooth', 392, 392, 0, 0.28, 0.28),
      t('sawtooth', 392, 392, 0.3, 0.14, 0.28),
      t('sawtooth', 587, 587, 0.46, 0.5, 0.3),
      t('triangle', 1174, 1174, 0.46, 0.5, 0.1),
    ],
    noises: [],
  },
  hazard_tide: {
    tones: [t('sine', 140, 60, 0.2, 0.7, 0.4)],
    noises: [
      {
        start: 0,
        dur: 1,
        gain: 0.45,
        filterFrom: 400,
        filterTo: 2400,
        filterType: 'bandpass',
        swell: true,
      },
      { start: 0.9, dur: 0.6, gain: 0.35, filterFrom: 3000, filterTo: 500, filterType: 'lowpass' },
    ],
  },
  combo_overload: {
    tones: [t('square', 220, 880, 0, 0.12, 0.3), t('sine', 130, 35, 0.1, 0.5, 0.9)],
    noises: [
      { start: 0.08, dur: 0.5, gain: 0.7, filterFrom: 5000, filterTo: 300, filterType: 'highpass' },
    ],
  },
  combo_shatter: {
    tones: [t('triangle', 2200, 900, 0, 0.2, 0.3), t('triangle', 1700, 600, 0.05, 0.25, 0.25)],
    noises: [
      { start: 0, dur: 0.35, gain: 0.7, filterFrom: 9000, filterTo: 3000, filterType: 'highpass' },
    ],
  },
  combo_steam: {
    tones: [t('sine', 300, 120, 0, 0.4, 0.25)],
    noises: [
      { start: 0, dur: 0.8, gain: 0.55, filterFrom: 4000, filterTo: 1500, filterType: 'bandpass' },
    ],
  },
  sudden_death: {
    // a slow dread drone, then two heartbeat thumps
    tones: [
      { ...t('sawtooth', 60, 40, 0, 1.4, 0.35), swell: true },
      t('sine', 62, 38, 1.2, 0.25, 0.9),
      t('sine', 58, 34, 1.5, 0.3, 0.8),
    ],
    noises: [
      { start: 0, dur: 1.4, gain: 0.2, filterFrom: 1200, filterTo: 150, filterType: 'lowpass' },
    ],
  },
  timer_tick: {
    tones: [t('square', 1500, 1300, 0, 0.035, 0.22), t('sine', 900, 700, 0, 0.05, 0.2)],
    noises: [],
  },
  hesitate_fizzle: {
    // a sputtering spell that dies
    tones: [t('sawtooth', 520, 90, 0, 0.35, 0.18), t('triangle', 300, 60, 0.05, 0.3, 0.12)],
    noises: [
      { start: 0, dur: 0.35, gain: 0.25, filterFrom: 4000, filterTo: 600, filterType: 'bandpass' },
    ],
  },
};

/** Names callers (arena choreography, HUD, companion) might use that differ from the registry ids. */
export const SFX_ALIASES: Readonly<Record<string, SfxId>> = {
  prediction_hit: 'prediction_correct',
  predict_correct: 'prediction_correct',
  prediction_success: 'prediction_correct',
  prediction_miss: 'prediction_wrong',
  predict_wrong: 'prediction_wrong',
  prediction_fail: 'prediction_wrong',
  decoy: 'decoy_puff',
  decoy_triggered: 'decoy_puff',
  fake_ultimate: 'fake_ultimate_fizzle',
  fake_ultimate_punish: 'fake_ultimate_fizzle',
  fizzle: 'fake_ultimate_fizzle',
  reflect: 'spell_reflect',
  reflection: 'spell_reflect',
  spell_reflection: 'spell_reflect',
  spell_reflected: 'spell_reflect',
  passive: 'passive_proc',
  passive_triggered: 'passive_proc',
  meow: 'cat_meow',
  hiss: 'cat_hiss',
  purr: 'cat_purr',
  cat: 'cat_meow',
  blip: 'dialogue_blip',
  speech: 'dialogue_blip',
  mana_storm: 'event_mana_storm',
  healing_spring: 'event_healing_spring',
  magical_eclipse: 'event_magical_eclipse',
  elemental_surge: 'event_elemental_surge',
  chaos_round: 'event_chaos_round',
  inferno: 'ult_inferno',
  absolute_zero: 'ult_absolute_zero',
  thunder_god: 'ult_thunder_god',
  deaths_embrace: 'ult_deaths_embrace',
  titans_bulwark: 'ult_titans_bulwark',
  shadow_feint: 'ult_shadow_feint',
  hesitate: 'hesitate_fizzle',
  timeout: 'hesitate_fizzle',
  tick: 'timer_tick',
  hazard: 'hazard_warning',
  eruption: 'hazard_eruption',
  blizzard: 'hazard_blizzard',
  restless_spirits: 'hazard_spirits',
  lightning_strike: 'hazard_lightning',
  royal_decree: 'hazard_decree',
  high_tide: 'hazard_tide',
  overload: 'combo_overload',
  shatter: 'combo_shatter',
  steam: 'combo_steam',
  banka_yadav: 'banka',
  banka_yadav_attack: 'banka',
};

const SFX_ID_SET: ReadonlySet<string> = new Set(SFX_IDS);

/** Resolves a registry id or alias (also `event_<id>` / `ultimate_<id>`) to a sound id, else null. */
export function resolveSfxId(name: string): SfxId | null {
  const direct = SFX_IDS.find((id) => id === name);
  if (direct) return direct;
  const alias = SFX_ALIASES[name];
  if (alias) return alias;
  for (const prefix of ['ultimate_', 'ult_', 'event_', 'round_event_', 'cat_']) {
    if (name.startsWith(prefix)) {
      const rest = name.slice(prefix.length);
      const viaRest = SFX_ALIASES[rest] ?? SFX_IDS.find((id) => id === rest);
      if (viaRest) return viaRest;
    }
  }
  return null;
}

export function isSfxId(name: string): name is SfxId {
  return SFX_ID_SET.has(name);
}

/**
 * Arenas and round events (COMBAT_RULES §15.1–§15.2). Pure data plus deterministic draw helpers.
 * All numbers are balance configuration — see docs/UPGRADE_BALANCE.md.
 */
import type { Element, RandomSource } from './types.js';

export const ARENA_IDS = [
  'moonlit_plains',
  'volcanic_crater',
  'frozen_tundra',
  'haunted_forest',
  'storm_temple',
  'royal_palace',
  'sunken_shrine',
] as const;
export type ArenaId = (typeof ARENA_IDS)[number];

/** Arenas the server may pick for a new match (the neutral arena is legacy/test only). */
export const ARENA_POOL: readonly ArenaId[] = [
  'volcanic_crater',
  'frozen_tundra',
  'haunted_forest',
  'storm_temple',
  'royal_palace',
  'sunken_shrine',
];

export interface ArenaConfig {
  id: ArenaId;
  /** Flat damage modifier for direct attacks of an element (may be negative; damage floors at 0). */
  elementDamage: Partial<Record<Element, number>>;
  /** Flat bonus to heals granted by actions of an element. */
  elementHeal: Partial<Record<Element, number>>;
  /** Flat bonus added to every newly granted shield (before the cap). */
  shieldBonus: number;
  /** Flat bonus to each Burning tick. */
  burnTickBonus: number;
  /** Extra damage added to every Soaked bonus. */
  soakedBonusExtra: number;
}

const neutral: Omit<ArenaConfig, 'id'> = {
  elementDamage: {},
  elementHeal: {},
  shieldBonus: 0,
  burnTickBonus: 0,
  soakedBonusExtra: 0,
};

export const ARENAS: Readonly<Record<ArenaId, ArenaConfig>> = {
  moonlit_plains: { ...neutral, id: 'moonlit_plains' },
  volcanic_crater: {
    ...neutral,
    id: 'volcanic_crater',
    elementDamage: { fire: 3 },
    burnTickBonus: 1,
  },
  frozen_tundra: { ...neutral, id: 'frozen_tundra', elementDamage: { ice: 3, fire: -2 } },
  haunted_forest: {
    ...neutral,
    id: 'haunted_forest',
    elementDamage: { shadow: 2 },
    elementHeal: { shadow: 2 },
  },
  storm_temple: { ...neutral, id: 'storm_temple', elementDamage: { lightning: 3 } },
  royal_palace: { ...neutral, id: 'royal_palace', shieldBonus: 4 },
  sunken_shrine: {
    ...neutral,
    id: 'sunken_shrine',
    elementDamage: { water: 3 },
    soakedBonusExtra: 2,
  },
};

export const ROUND_EVENT_IDS = [
  'mana_storm',
  'healing_spring',
  'magical_eclipse',
  'elemental_surge',
  'chaos_round',
] as const;
export type RoundEventId = (typeof ROUND_EVENT_IDS)[number];

export const SURGE_ELEMENTS = ['fire', 'water', 'ice', 'lightning', 'shadow'] as const;
export type SurgeElement = (typeof SURGE_ELEMENTS)[number];

export interface RoundEvent {
  id: RoundEventId;
  /** Only for elemental_surge. */
  element: SurgeElement | null;
}

export const ROUND_EVENT_CONFIG = {
  /** Events occur on rounds divisible by this number. */
  everyNRounds: 3,
  manaStormBonus: 2,
  healingSpringHeal: 6,
  eclipseChargeMultiplier: 2,
  surgeDamageBonus: 4,
  chaosCostReduction: 1,
  chaosMinimumCost: 1,
} as const;

export function isEventRound(round: number): boolean {
  return round > 0 && round % ROUND_EVENT_CONFIG.everyNRounds === 0;
}

/** Deterministically draw the event for `round` (null on non-event rounds; no draws consumed). */
export function drawRoundEvent(round: number, random: RandomSource): RoundEvent | null {
  if (!isEventRound(round)) return null;
  const id = ROUND_EVENT_IDS[random.nextInt(ROUND_EVENT_IDS.length)];
  if (id === undefined) throw new RangeError('random source returned out-of-range index');
  if (id !== 'elemental_surge') return { id, element: null };
  const element = SURGE_ELEMENTS[random.nextInt(SURGE_ELEMENTS.length)];
  if (element === undefined) throw new RangeError('random source returned out-of-range index');
  return { id, element };
}

/** Arena hazards (COMBAT_RULES §16.3). */
export const HAZARD_IDS = [
  'eruption',
  'blizzard',
  'restless_spirits',
  'lightning_strike',
  'royal_decree',
  'high_tide',
] as const;
export type HazardId = (typeof HAZARD_IDS)[number];

export const HAZARD_CONFIG = {
  /** Hazards trigger at the start of every round divisible by this number. */
  everyNRounds: 5,
  eruptionDamage: 8,
  lightningStrikeDamage: 10,
  royalDecreeShield: 8,
  /** Shield lasts through R + this (until the end of the next round). */
  royalDecreeShieldDurationRounds: 1,
  /** Frozen / Soaked from hazards last through the trigger round only. */
  blizzardDurationRounds: 0,
  highTideDurationRounds: 0,
  /** Cursed lasts the trigger round and the next one. */
  restlessSpiritsDurationRounds: 1,
  /** Health can never be reduced below this by a hazard. */
  healthFloor: 1,
} as const;

/** One hazard per arena (moonlit_plains has none). */
export const HAZARDS: Readonly<Partial<Record<ArenaId, HazardId>>> = {
  volcanic_crater: 'eruption',
  frozen_tundra: 'blizzard',
  haunted_forest: 'restless_spirits',
  storm_temple: 'lightning_strike',
  royal_palace: 'royal_decree',
  sunken_shrine: 'high_tide',
};

export function isHazardRound(round: number): boolean {
  return round > 0 && round % HAZARD_CONFIG.everyNRounds === 0;
}

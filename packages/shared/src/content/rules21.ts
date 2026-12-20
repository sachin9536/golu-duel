/**
 * Display content for rules 2.1.0 (COMBAT_RULES §16): hazards, element combos, match modes, the
 * turn timer, the spellbook draft and sudden death. Numbers come from the engine config; edit
 * text here, never in components.
 */
import { COMBOS, DRAFT_PICK_COUNT, DRAFT_POOL, HAZARD_CONFIG, MODES } from '@golu/combat-engine';
import type {
  ActionCategory,
  ActionId,
  ArenaId,
  ComboId,
  HazardId,
  MatchMode,
  MatchOptions,
} from '@golu/combat-engine';
import { ACTION_DISPLAY } from './catalog.js';

export interface HazardDisplay {
  name: string;
  /** The arena this hazard belongs to. */
  arenaId: ArenaId;
  glyph: string;
  color: string;
  /** Shown in the round before the hazard (so players can prepare). */
  warning: string;
  /** Shown when the hazard triggers. */
  effect: string;
}

const every = HAZARD_CONFIG.everyNRounds;

export const HAZARD_DISPLAY: Readonly<Record<HazardId, HazardDisplay>> = {
  eruption: {
    name: 'Eruption',
    arenaId: 'volcanic_crater',
    glyph: '🌋',
    color: '#ff5a1f',
    warning: 'The crater rumbles. An eruption hits next round: shield up!',
    effect: `Both players take ${HAZARD_CONFIG.eruptionDamage} damage (shields absorb it first; never below 1 health).`,
  },
  blizzard: {
    name: 'Blizzard',
    arenaId: 'frozen_tundra',
    glyph: '🌨️',
    color: '#8fdcff',
    warning: 'A blizzard is rolling in. Next round nobody can Dodge.',
    effect: 'Both players are Frozen this round and cannot Dodge.',
  },
  restless_spirits: {
    name: 'Restless Spirits',
    arenaId: 'haunted_forest',
    glyph: '👻',
    color: '#6b4aa8',
    warning: 'The spirits are stirring. Next round both players will be Cursed.',
    effect: 'Both players are Cursed for 2 rounds (healing is halved).',
  },
  lightning_strike: {
    name: 'Lightning Strike',
    arenaId: 'storm_temple',
    glyph: '🌩️',
    color: '#ffe94d',
    warning: 'Thunder gathers overhead. Next round lightning strikes one wizard.',
    effect: `Lightning strikes one random player for ${HAZARD_CONFIG.lightningStrikeDamage} damage (shields absorb it first; never below 1 health).`,
  },
  royal_decree: {
    name: 'Royal Decree',
    arenaId: 'royal_palace',
    glyph: '📜',
    color: '#ffd24a',
    warning: 'A royal decree is coming. Next round both wizards are granted a ward.',
    effect: `Both players gain an ${HAZARD_CONFIG.royalDecreeShield} shield until the end of the next round.`,
  },
  high_tide: {
    name: 'High Tide',
    arenaId: 'sunken_shrine',
    glyph: '🌊',
    color: '#3fa7ff',
    warning: 'The tide is rising. Next round both players will be Soaked.',
    effect: 'Both players are Soaked this round (Lightning and Ice combos hit harder).',
  },
};

/** Plain-language cadence line for the HUD, e.g. "Every 5th round". */
export const HAZARD_CADENCE_TEXT = `Every ${every}th round`;

export interface ComboDisplay {
  name: string;
  glyph: string;
  color: string;
  /** The rule as shown in the card/help text. */
  rule: string;
}

export const COMBO_DISPLAY: Readonly<Record<ComboId, ComboDisplay>> = {
  melt: {
    name: 'Melt',
    glyph: '🔥',
    color: '#ff8a3d',
    rule: `Fireball against a Frozen target: +${COMBOS.melt.bonus} damage and the target thaws.`,
  },
  shock: {
    name: 'Shock',
    glyph: '⚡',
    color: '#ffe94d',
    rule: `Lightning against a Soaked target: +${COMBOS.shock.bonus} damage and the Soaked is consumed.`,
  },
  overload: {
    name: 'Overload',
    glyph: '💥',
    color: '#ffb02e',
    rule: `Lightning against a Burning target: +${COMBOS.overload.bonus} damage and the Burning is consumed.`,
  },
  shatter: {
    name: 'Shatter',
    glyph: '🧊',
    color: '#9be7ff',
    rule: `Ice against a Soaked target: +${COMBOS.shatter.bonus} damage and the Soaked is consumed (Frozen still applies).`,
  },
  steam: {
    name: 'Steam',
    glyph: '♨️',
    color: '#dfe8f2',
    rule: `Water against a Burning target: +${COMBOS.steam.bonus} damage and the Burning is put out.`,
  },
};

export interface ModeDisplay {
  name: string;
  glyph: string;
  /** One-line summary for the create-match screen and the HUD. */
  summary: string;
  maxHealth: number;
  startMana: number;
}

export const MODE_DISPLAY: Readonly<Record<MatchMode, ModeDisplay>> = {
  standard: {
    name: 'Standard',
    glyph: '⚔️',
    summary: `${MODES.standard.maxHealth} health, the full duel.`,
    maxHealth: MODES.standard.maxHealth,
    startMana: MODES.standard.startMana,
  },
  quick: {
    name: 'Quick Duel',
    glyph: '⚡',
    summary: `${MODES.quick.maxHealth} health, ${MODES.quick.startMana} starting mana and a faster ultimate meter. About a 3-minute match.`,
    maxHealth: MODES.quick.maxHealth,
    startMana: MODES.quick.startMana,
  },
};

export const MATCH_MODE_ORDER: readonly MatchMode[] = ['standard', 'quick'];

export const TURN_TIMER_DISPLAY: Readonly<
  Record<'off' | '30', { label: string; seconds: number | null; summary: string }>
> = {
  off: { label: 'No timer', seconds: null, summary: 'Take as long as you like.' },
  '30': {
    label: '30 seconds',
    seconds: 30,
    summary: 'Lock in within 30 seconds or you hesitate and skip the round.',
  },
};

export const DEFAULT_MATCH_OPTIONS: MatchOptions = { mode: 'standard', turnSeconds: null };

/** Short text for a match's options, e.g. "Quick Duel, 30s timer". */
export function matchOptionsLabel(options: MatchOptions): string {
  const mode = MODE_DISPLAY[options.mode].name;
  return options.turnSeconds === null ? mode : `${mode}, ${options.turnSeconds}s timer`;
}

export const SUDDEN_DEATH_DISPLAY = {
  name: 'Sudden Death',
  glyph: '☠️',
  color: '#ff2e63',
  /** Banner when a double knockout sends the match into sudden death. */
  banner: 'Both wizards fell at once! Sudden Death: 1 health each, no shields. Next knockout wins.',
  rule: 'If both wizards reach 0 health in the same round, both return with 1 health and no shields. If it happens again, the player who dealt more damage that round wins; equal damage is a draw.',
} as const;

/** The server's internal auto-lock when the turn timer runs out. Shown in the log only, never as a card. */
export const HESITATE_DISPLAY = {
  name: 'Hesitated',
  glyph: '⏳',
  color: '#9aa3b2',
  description: 'Ran out of time and did nothing this round.',
} as const;

export interface DraftSection {
  category: ActionCategory;
  name: string;
  actions: readonly ActionId[];
}

const SECTION_NAMES: Readonly<Record<ActionCategory, string>> = {
  attack: 'Attack spells',
  defence: 'Defence',
  utility: 'Tricks and utility',
  ultimate: 'Bluffs',
};

/** Display order inside the draft; sections follow the order below, cards follow pool order. */
const SECTION_ORDER: readonly ActionCategory[] = ['attack', 'defence', 'utility', 'ultimate'];

/** The 14-card draft pool grouped by public category, in display order. Empty sections are omitted. */
export const DRAFT_SECTIONS: readonly DraftSection[] = SECTION_ORDER.map((category) => ({
  category,
  name: SECTION_NAMES[category],
  actions: DRAFT_POOL.filter((id) => ACTION_DISPLAY[id].category === category),
})).filter((s) => s.actions.length > 0);

/** Flat display order of the draft pool (section by section). */
export const DRAFT_DISPLAY_ORDER: readonly ActionId[] = DRAFT_SECTIONS.flatMap((s) => s.actions);

export const DRAFT_TEXT = {
  pickCount: DRAFT_PICK_COUNT,
  title: 'Choose your spellbook',
  hint: `Pick exactly ${DRAFT_PICK_COUNT} spells. Your signature spell, your ultimate and Banka Yadav Attack are always in your hand.`,
  recommended: 'Use recommended',
} as const;

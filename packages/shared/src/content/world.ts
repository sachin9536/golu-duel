/**
 * Display content for rules 2.0.0: categories, arenas, round events, passives and cat skins.
 * Numbers mirror packages/combat-engine/src (arenas.ts, config.ts); edit text here, never in
 * components.
 */
import type {
  ActionCategory,
  ArenaId,
  PassiveId,
  RoundEvent,
  RoundEventId,
  SurgeElement,
} from '@golu/combat-engine';

export interface CategoryDisplay {
  name: string;
  glyph: string;
  color: string;
  description: string;
}

export const CATEGORY_DISPLAY: Readonly<Record<ActionCategory, CategoryDisplay>> = {
  attack: {
    name: 'Attack',
    glyph: '⚔️',
    color: '#ff6a3d',
    description: 'Spells that hit the opponent for damage.',
  },
  defence: {
    name: 'Defence',
    glyph: '🛡️',
    color: '#7fb8ff',
    description: 'Shields, dodges, counters and reflections.',
  },
  utility: {
    name: 'Utility',
    glyph: '✨',
    color: '#c3a6ff',
    description: 'Summons and tricks that do not hit directly.',
  },
  ultimate: {
    name: 'Ultimate',
    glyph: '💥',
    color: '#ff2e63',
    description: 'Big finishers that need a full ultimate meter (Fake Ultimate included).',
  },
};

export interface ArenaDisplay {
  name: string;
  flavour: string;
  /** Plain-language modifier lines shown in the lobby and HUD. */
  modifiers: readonly string[];
  glyph: string;
  color: string;
}

export const ARENA_DISPLAY: Readonly<Record<ArenaId, ArenaDisplay>> = {
  moonlit_plains: {
    name: 'Moonlit Plains',
    flavour: 'A quiet, silver-lit field. Nobody has the advantage here.',
    modifiers: ['No arena modifiers'],
    glyph: '🌙',
    color: '#8aa4d6',
  },
  volcanic_crater: {
    name: 'Volcanic Crater',
    flavour: 'The ground glows and the air shimmers. Fire loves it here.',
    modifiers: ['Fire attacks +3 damage', 'Burning ticks for 4'],
    glyph: '🌋',
    color: '#ff5a1f',
  },
  frozen_tundra: {
    name: 'Frozen Tundra',
    flavour: 'A howling white waste where ice bites harder and flames sputter.',
    modifiers: ['Ice attacks +3 damage', 'Fire attacks -2 damage'],
    glyph: '🏔️',
    color: '#8fdcff',
  },
  haunted_forest: {
    name: 'Haunted Forest',
    flavour: 'Whispers in the branches feed every shadow spell.',
    modifiers: ['Shadow attacks +2 damage', 'Shadow heals +2'],
    glyph: '🌲',
    color: '#6b4aa8',
  },
  storm_temple: {
    name: 'Storm Temple',
    flavour: 'Lightning crawls over ancient pillars, waiting for a caster.',
    modifiers: ['Lightning attacks +3 damage'],
    glyph: '⛩️',
    color: '#ffe94d',
  },
  royal_palace: {
    name: 'Royal Palace',
    flavour: 'Golden halls where even a simple ward comes with a royal polish.',
    modifiers: ['Every new shield +4'],
    glyph: '👑',
    color: '#ffd24a',
  },
  sunken_shrine: {
    name: 'Sunken Shrine',
    flavour: 'Water drips from every stone, and everything is a little damp.',
    modifiers: ['Water attacks +3 damage', 'Shock (Lightning vs Soaked) +2 larger'],
    glyph: '🌊',
    color: '#3fa7ff',
  },
};

export interface RoundEventDisplay {
  name: string;
  glyph: string;
  color: string;
  description: string;
}

export const ROUND_EVENT_DISPLAY: Readonly<Record<RoundEventId, RoundEventDisplay>> = {
  mana_storm: {
    name: 'Mana Storm',
    glyph: '🌀',
    color: '#5aa8ff',
    description: 'Both players gain +2 extra mana at the start of the round.',
  },
  healing_spring: {
    name: 'Healing Spring',
    glyph: '⛲',
    color: '#6fe3a0',
    description: 'Both players heal 6 at the start of the round.',
  },
  magical_eclipse: {
    name: 'Magical Eclipse',
    glyph: '🌑',
    color: '#9d7dff',
    description: 'Ultimate charge gained this round is doubled.',
  },
  elemental_surge: {
    name: 'Elemental Surge',
    glyph: '🌈',
    color: '#ffb347',
    description: 'Attacks of the surging element deal +4 damage this round.',
  },
  chaos_round: {
    name: 'Chaos Round',
    glyph: '🎲',
    color: '#ff6fb5',
    description: 'Every action that costs mana costs 1 less this round (minimum 1).',
  },
};

export const SURGE_ELEMENT_DISPLAY: Readonly<
  Record<SurgeElement, { name: string; glyph: string }>
> = {
  fire: { name: 'Fire', glyph: '🔥' },
  water: { name: 'Water', glyph: '🌊' },
  ice: { name: 'Ice', glyph: '❄️' },
  lightning: { name: 'Lightning', glyph: '⚡' },
  shadow: { name: 'Shadow', glyph: '🌑' },
};

/** Title for an announced round event, e.g. "Elemental Surge: Fire". */
export function roundEventTitle(event: RoundEvent): string {
  const base = ROUND_EVENT_DISPLAY[event.id].name;
  return event.element === null ? base : `${base}: ${SURGE_ELEMENT_DISPLAY[event.element].name}`;
}

export interface PassiveDisplay {
  name: string;
  /** What the public `stacks` counter is called for this passive (null if it has none). */
  stackLabel: string | null;
  maxStacks: number | null;
  glyph: string;
  rule: string;
}

export const PASSIVE_DISPLAY: Readonly<Record<PassiveId, PassiveDisplay>> = {
  rising_flames: {
    name: 'Rising Flames',
    stackLabel: 'Heat',
    maxStacks: 2,
    glyph: '🔥',
    rule: 'Each Fire attack that lands grants 1 Heat (max 2). Fire attacks deal +1 damage per Heat. An Ice attack that hits you wipes your Heat.',
  },
  frozen_focus: {
    name: 'Frozen Focus',
    stackLabel: null,
    maxStacks: null,
    glyph: '❄️',
    rule: 'Your Frozen lasts one extra round. Your Ice attacks deal +3 damage to a target that is already Frozen.',
  },
  charged_energy: {
    name: 'Charged Energy',
    stackLabel: 'Charge',
    maxStacks: 3,
    glyph: '⚡',
    rule: 'Each Lightning attack that lands grants 1 Charge (max 3). A Lightning attack cast with 3 Charge deals +8 damage and spends all Charge.',
  },
  soul_harvest: {
    name: 'Soul Harvest',
    stackLabel: 'Souls',
    maxStacks: 3,
    glyph: '💀',
    rule: 'An attack that deals 10 or more health damage grants 1 Soul (max 3). Each Soul adds +1 to your Shadow heals.',
  },
  unbreakable: {
    name: 'Unbreakable',
    stackLabel: null,
    maxStacks: null,
    glyph: '⛰️',
    rule: 'Stone Wall grants 18 shield. Once per match, when damage leaves you with 1 to 30 health, gain a 4 shield until the end of the next round.',
  },
  elusive_presence: {
    name: 'Elusive Presence',
    stackLabel: null,
    maxStacks: null,
    glyph: '🌑',
    rule: 'Every successful Dodge refunds 1 mana and makes your direct attacks deal +4 damage next round.',
  },
};

/** Cosmetic cat companion skins. All are available to everyone; nothing is locked. */
export const CAT_SKINS = ['classic', 'royal', 'shadow', 'fire', 'frost'] as const;
export type CatSkin = (typeof CAT_SKINS)[number];
export const DEFAULT_CAT_SKIN: CatSkin = 'classic';

export const CAT_SKIN_DISPLAY: Readonly<Record<CatSkin, { name: string; color: string }>> = {
  classic: { name: 'Classic Savita Billi', color: '#f0a040' },
  royal: { name: 'Royal Savita Billi', color: '#ffd24a' },
  shadow: { name: 'Shadow Savita Billi', color: '#8d5cff' },
  fire: { name: 'Fire Savita Billi', color: '#ff6a3d' },
  frost: { name: 'Frost Savita Billi', color: '#8fdcff' },
};

export function isCatSkin(v: unknown): v is CatSkin {
  return typeof v === 'string' && (CAT_SKINS as readonly string[]).includes(v);
}

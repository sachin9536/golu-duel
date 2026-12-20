/**
 * Display content for actions and characters. Balance numbers come from the engine config;
 * this file only holds names, descriptions and colours.
 */
import { BILLI_SLASH_DAMAGE, COMBO_BONUS, getActionCategory } from '@golu/combat-engine';
import type { ActionCategory, ActionId, CharacterId, StatusId } from '@golu/combat-engine';

export interface ActionDisplay {
  name: string;
  /** Public category (attack / defence / utility / ultimate); derived from the engine. */
  category: ActionCategory;
  /** Personalised phrase shown with the action, if any. */
  phrase: string | null;
  description: string;
  /** Short glyph used by the placeholder UI art. */
  glyph: string;
  color: string;
}

const ACTION_DISPLAY_BASE: Readonly<Record<ActionId, Omit<ActionDisplay, 'category'>>> = {
  fireball: {
    name: 'Fireball',
    phrase: null,
    description: `18 fire damage and applies Burning (3 damage at the end of the next 2 rounds). Melt: +${COMBO_BONUS} vs Frozen and thaws them.`,
    glyph: '🔥',
    color: '#ff7a2f',
  },
  water_surge: {
    name: 'Water Surge',
    phrase: null,
    description: '12 water damage, applies Soaked to the target and washes off your own Burning.',
    glyph: '🌊',
    color: '#3fa7ff',
  },
  ice_shard: {
    name: 'Ice Shard',
    phrase: null,
    description: '14 ice damage and applies Frozen (target cannot Dodge next round).',
    glyph: '❄️',
    color: '#9be7ff',
  },
  lightning_bolt: {
    name: 'Lightning Bolt',
    phrase: null,
    description: `20 lightning damage. Shock: +${COMBO_BONUS} vs Soaked (consumes Soaked); Overload: +${COMBO_BONUS} vs Burning (consumes Burning).`,
    glyph: '⚡',
    color: '#ffe14d',
  },
  shadow_drain: {
    name: 'Shadow Drain',
    phrase: null,
    description: '12 shadow damage and heals you 5 if it lands.',
    glyph: '🌑',
    color: '#a46bff',
  },
  stone_wall: {
    name: 'Stone Wall',
    phrase: null,
    description: 'Gain 16 shield for this round and the next. 1-round cooldown.',
    glyph: '🧱',
    color: '#c79a5b',
  },
  dodge: {
    name: 'Dodge',
    phrase: 'dosto ke sath hu, bahar hu',
    description:
      'Avoid the opponent’s direct attack this round. Does not stop Burning. Not usable while Frozen.',
    glyph: '💨',
    color: '#7fe0c4',
  },
  counterspell: {
    name: 'Counterspell',
    phrase: null,
    description:
      'Cancel the opponent’s counterable attack this round. Cannot stop Banka Yadav Attack.',
    glyph: '🛡️',
    color: '#ff6fb5',
  },
  flame_burst: {
    name: 'Flame Burst',
    phrase: null,
    description: '19 fire damage and applies Burning. 2-round cooldown.',
    glyph: '☄️',
    color: '#ff4d2e',
  },
  frost_prison: {
    name: 'Frost Prison',
    phrase: null,
    description: '10 ice damage and applies Frozen. 2-round cooldown.',
    glyph: '🧊',
    color: '#7cc8ff',
  },
  chain_spark: {
    name: 'Chain Spark',
    phrase: null,
    description: `22 lightning damage. Shock: +${COMBO_BONUS} vs Soaked (consumes Soaked). 3-round cooldown.`,
    glyph: '🌩️',
    color: '#fff06a',
  },
  soul_siphon: {
    name: 'Soul Siphon',
    phrase: null,
    description: '16 shadow damage and heals you 6 if it lands. 3-round cooldown.',
    glyph: '💀',
    color: '#8d5cff',
  },
  mountain_guard: {
    name: 'Mountain Guard',
    phrase: null,
    description: 'Gain 14 shield for this round and the next. 3-round cooldown.',
    glyph: '⛰️',
    color: '#b98b4e',
  },
  shadow_curse: {
    name: 'Shadow Curse',
    phrase: null,
    description: '8 shadow damage and applies Cursed (next heal halved). 2-round cooldown.',
    glyph: '🕯️',
    color: '#c06bff',
  },
  lallu_defence: {
    name: 'Lallu Defence Manipulator',
    phrase: 'Lallu Defence Manipulator',
    description: 'A big golden bubble: 20 shield for this round and the next. 3-round cooldown.',
    glyph: '🫧',
    color: '#ffd24a',
  },
  billi_summon: {
    name: 'Savita Billi',
    phrase: 'bbby billi dila do',
    description: `Savita Billi slashes the opponent for ${BILLI_SLASH_DAMAGE} damage (can be dodged, countered or reflected) and always gives you one random boon: heal 8, shield 10, or weaken the opponent’s next attack by 6. 4-round cooldown.`,
    glyph: '🐱',
    color: '#ffb3d9',
  },
  khushi_steal: {
    name: 'Khushi Steal',
    phrase: 'khushi bhut paise wali hai',
    description: '6 damage and steal up to 2 mana. 3-round cooldown.',
    glyph: '🪙',
    color: '#ffcf3f',
  },
  banka_yadav: {
    name: 'Banka Yadav Attack',
    phrase: 'banka yadav attack!',
    description:
      'Legendary ultimate: 36 damage. Needs a full ultimate meter. Can be dodged or shielded, but not countered.',
    glyph: '💥',
    color: '#ff2e63',
  },
  decoy_spell: {
    name: 'Decoy Spell',
    phrase: null,
    description:
      'A shimmering fake. If the opponent tried a Free Read this round, the guess fails (even a right one) and you gain 8 shield for this round and the next. 2-round cooldown.',
    glyph: '🎭',
    color: '#d9a7ff',
  },
  fake_ultimate: {
    name: 'Fake Ultimate',
    phrase: null,
    description:
      'Needs a full ultimate meter but spends none. If the opponent plays a defence action, they lose 2 mana and you gain 2. 3-round cooldown.',
    glyph: '🃏',
    color: '#ff9ec7',
  },
  spell_reflection: {
    name: 'Spell Reflection',
    phrase: null,
    description:
      'Cancel the opponent’s counterable attack and send back 50% of its base damage, through shields. Does nothing against ultimates. 3-round cooldown.',
    glyph: '🪞',
    color: '#9fe8ff',
  },
  inferno: {
    name: 'Inferno',
    phrase: null,
    description:
      'Pyromancer ultimate: 28 fire damage and Burning. Needs a full ultimate meter. Cannot be countered or reflected.',
    glyph: '🌋',
    color: '#ff5a1f',
  },
  absolute_zero: {
    name: 'Absolute Zero',
    phrase: null,
    description:
      'Frost Witch ultimate: 22 ice damage and Frozen. Needs a full ultimate meter. Cannot be countered or reflected.',
    glyph: '🥶',
    color: '#8fdcff',
  },
  thunder_god: {
    name: 'Thunder God',
    phrase: null,
    description: `Stormcaller ultimate: 30 lightning damage, Shock +${COMBO_BONUS} against Soaked (consumes Soaked). Needs a full ultimate meter. Cannot be countered or reflected.`,
    glyph: '🌪️',
    color: '#ffe94d',
  },
  deaths_embrace: {
    name: 'Death’s Embrace',
    phrase: null,
    description:
      'Necromancer ultimate: 24 shadow damage and heal 12 if it lands. Needs a full ultimate meter. Cannot be countered or reflected.',
    glyph: '☠️',
    color: '#9d4dff',
  },
  titans_bulwark: {
    name: 'Titan’s Bulwark',
    phrase: null,
    description:
      'Earth Guardian ultimate: gain 20 shield for this round and the next, and heal 6. Needs a full ultimate meter.',
    glyph: '🗿',
    color: '#c99a5b',
  },
  shadow_feint: {
    name: 'Shadow Feint',
    phrase: null,
    description:
      'Shadow Mage ultimate: 24 shadow damage that cannot be dodged, and applies Cursed. Needs a full ultimate meter. Cannot be countered or reflected.',
    glyph: '🌘',
    color: '#7b2fd1',
  },
};

export const ACTION_DISPLAY: Readonly<Record<ActionId, ActionDisplay>> = Object.fromEntries(
  (Object.entries(ACTION_DISPLAY_BASE) as Array<[ActionId, Omit<ActionDisplay, 'category'>]>).map(
    ([id, d]) => [id, { ...d, category: getActionCategory(id) }],
  ),
) as Record<ActionId, ActionDisplay>;

export interface CharacterDisplay {
  name: string;
  role: string;
  /** Passive name and rule text (see also PASSIVE_DISPLAY). */
  passiveName: string;
  passive: string;
  /** Character ultimate action. */
  ultimateId: ActionId;
  playstyle: string;
  color: string;
  accent: string;
  glyph: string;
}

export const CHARACTER_DISPLAY: Readonly<Record<CharacterId, CharacterDisplay>> = {
  pyromancer: {
    name: 'Pyromancer',
    role: 'Aggressive damage',
    passiveName: 'Rising Flames',
    passive:
      'Each Fire attack that lands grants 1 Heat (max 2); Fire attacks deal +1 damage per Heat. Ice attacks that hit you wipe your Heat.',
    ultimateId: 'inferno',
    playstyle: 'Keep the pressure on with fire and Burning.',
    color: '#ff6a3d',
    accent: '#ffd166',
    glyph: '🔥',
  },
  frost_witch: {
    name: 'Frost Witch',
    role: 'Control',
    passiveName: 'Frozen Focus',
    passive:
      'Your Frozen lasts one extra round, and your Ice attacks deal +3 damage to a target that is already Frozen.',
    ultimateId: 'absolute_zero',
    playstyle: 'Lock down dodges and set up big hits.',
    color: '#6ec6ff',
    accent: '#e0f7ff',
    glyph: '❄️',
  },
  stormcaller: {
    name: 'Stormcaller',
    role: 'Burst damage',
    passiveName: 'Charged Energy',
    passive:
      'Each Lightning attack that lands grants 1 Charge (max 3). With 3 Charge your next Lightning attack deals +8 and spends it.',
    ultimateId: 'thunder_god',
    playstyle: 'Soak them, then strike.',
    color: '#ffd93d',
    accent: '#6c5ce7',
    glyph: '⚡',
  },
  necromancer: {
    name: 'Necromancer',
    role: 'Sustain',
    passiveName: 'Soul Harvest',
    passive:
      'Dealing 10 or more health damage with an attack grants 1 Soul (max 3). Each Soul adds +1 to your Shadow heals.',
    ultimateId: 'deaths_embrace',
    playstyle: 'Outlast the opponent by draining their life.',
    color: '#9b5de5',
    accent: '#c7f9cc',
    glyph: '💀',
  },
  earth_guardian: {
    name: 'Earth Guardian',
    role: 'Protection',
    passiveName: 'Unbreakable',
    passive:
      'Stone Wall grants 18 shield. Once per match, when damage leaves you at 30 health or less (but alive), gain a 4 shield.',
    ultimateId: 'titans_bulwark',
    playstyle: 'Turtle up and counter-punch.',
    color: '#b5835a',
    accent: '#90be6d',
    glyph: '⛰️',
  },
  shadow_mage: {
    name: 'Shadow Mage',
    role: 'Evasion & disruption',
    passiveName: 'Elusive Presence',
    passive:
      'Every successful Dodge refunds 1 mana and makes your attacks next round deal +4 damage.',
    ultimateId: 'shadow_feint',
    playstyle: 'Slip away, curse, and outsmart.',
    color: '#5a189a',
    accent: '#ff70a6',
    glyph: '🌑',
  },
};

export const STATUS_DISPLAY: Readonly<
  Record<StatusId, { name: string; glyph: string; description: string }>
> = {
  burning: {
    name: 'Burning',
    glyph: '🔥',
    description: 'Takes 3 damage at the end of each round.',
  },
  soaked: {
    name: 'Soaked',
    glyph: '💧',
    description: `Lightning (Shock) and Ice (Shatter) deal +${COMBO_BONUS} and remove Soaked.`,
  },
  frozen: {
    name: 'Frozen',
    glyph: '🧊',
    description: `Cannot Dodge. Fireball (Melt) deals +${COMBO_BONUS} and thaws.`,
  },
  cursed: { name: 'Cursed', glyph: '🕯️', description: 'The next heal is halved.' },
};

export const BILLI_OUTCOME_DISPLAY = {
  heal_8: 'Savita Billi purrs and heals 8 health',
  shield_10: 'Savita Billi curls into a 10-point shield',
  reduce_next_attack_6: 'Savita Billi hisses: the opponent’s next attack is weakened by 6',
} as const;

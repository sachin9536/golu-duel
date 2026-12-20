/**
 * Typed balance configuration. All numbers live here, not in the resolver.
 * Values mirror docs/COMBAT_RULES.md §1, §5–§10 and §14.1.
 */
import type {
  ActionCategory,
  ActionGroup,
  ActionId,
  BilliOutcome,
  CharacterId,
  ComboId,
  Element,
  PassiveId,
  MatchMode,
  RoundActionId,
  ShieldSource,
  StatusId,
} from './types.js';

export const RULES_VERSION = '2.2.0';

export const LIMITS = {
  maxHealth: 100,
  startHealth: 100,
  maxMana: 10,
  startMana: 5,
  manaRegenPerRound: 2,
  maxShield: 30,
  maxUltimateCharge: 100,
  /** Ultimate charge: 1 per N points of health damage dealt/received (floor per round). */
  chargeDamageDivisor: 2,
} as const;

/** Per-mode numbers (COMBAT_RULES §16.1). Standard mirrors LIMITS. */
export const MODES: Readonly<
  Record<MatchMode, { maxHealth: number; startMana: number; chargeDamageDivisor: number }>
> = {
  standard: {
    maxHealth: LIMITS.maxHealth,
    startMana: LIMITS.startMana,
    chargeDamageDivisor: LIMITS.chargeDamageDivisor,
  },
  quick: { maxHealth: 60, startMana: 6, chargeDamageDivisor: 1 },
};

export const TURN_SECONDS_OPTIONS = [null, 30] as const;

/** Every element combo adds this flat bonus (COMBAT_RULES §17.1). */
export const COMBO_BONUS = 5;

/** Element combo bonuses (COMBAT_RULES §16.4, uniform +5 since §17.1). Each consumes the required status. */
export const COMBOS: Readonly<
  Record<
    ComboId,
    {
      element: Element;
      requires: StatusId;
      bonus: number;
      removes: true;
      /** Restricts the combo to a single action (Melt is Fireball-only). */
      onlyAction?: ActionId;
    }
  >
> = {
  melt: {
    element: 'fire',
    requires: 'frozen',
    bonus: COMBO_BONUS,
    removes: true,
    onlyAction: 'fireball',
  },
  shock: { element: 'lightning', requires: 'soaked', bonus: COMBO_BONUS, removes: true },
  overload: { element: 'lightning', requires: 'burning', bonus: COMBO_BONUS, removes: true },
  shatter: { element: 'ice', requires: 'soaked', bonus: COMBO_BONUS, removes: true },
  steam: { element: 'water', requires: 'burning', bonus: COMBO_BONUS, removes: true },
};

/** Evaluation order of combos (also the order of COMBO_TRIGGERED events for one hit). */
export const COMBO_ORDER = ['melt', 'shock', 'overload', 'shatter', 'steam'] as const;

/** Overdrive (COMBAT_RULES §17.3): low-health comeback mana. */
export const OVERDRIVE = {
  /** Active at the start of a round when health <= floor(maxHealth * healthFraction). */
  healthFraction: 0.25,
  bonusMana: 1,
} as const;

/** Slash of Savita Billi (COMBAT_RULES §17.4). */
export const BILLI_SLASH_DAMAGE = 8;

export interface StatusApplication {
  status: StatusId;
  /** Number of rounds after the application round the status remains (expiresAfterRound = R + n). */
  durationRounds: number;
}

export interface ActionConfig {
  id: ActionId;
  group: ActionGroup;
  /** Public category used by prediction (§15.5). */
  category: ActionCategory;
  element: Element;
  manaCost: number;
  /** Ultimate charge spent when the action is used (ultimates). */
  chargeCost: number;
  /** Needs a full ultimate bar without spending it (fake_ultimate). Spending actions use chargeCost. */
  requiresCharge: boolean;
  cooldown: number;
  /** Targets the opponent: a direct single-target attack (dodgeable). */
  targetsOpponent: boolean;
  counterable: boolean;
  /** Spell Reflection may reflect it (counterable and not an ultimate). */
  reflectable: boolean;
  /** Dodge has no effect against it (Shadow Feint). */
  ignoresDodge: boolean;
  baseDamage: number;
  /** Heal applied to the caster only if the attack resolves (not dodged/countered). */
  healOnHit: number;
  /** Unconditional self heal applied in step 8 (Titan's Bulwark). */
  selfHeal: number;
  /** Shield granted to the caster in defensive setup. */
  shield: { amount: number; durationRounds: number; source: ShieldSource } | null;
  appliesStatus: StatusApplication | null;
  /** Removes the caster's own Burning (Water Surge). */
  cleansesCasterBurning: boolean;
  /** Mana stolen from the opponent if the attack resolves. */
  manaSteal: number;
  /** Signature actions belong to exactly one character. */
  signatureOf: CharacterId | null;
}

const base = {
  category: 'utility' as ActionCategory,
  chargeCost: 0,
  requiresCharge: false,
  cooldown: 0,
  targetsOpponent: false,
  counterable: false,
  reflectable: false,
  ignoresDodge: false,
  baseDamage: 0,
  healOnHit: 0,
  selfHeal: 0,
  shield: null,
  appliesStatus: null,
  cleansesCasterBurning: false,
  manaSteal: 0,
  signatureOf: null,
} satisfies Partial<ActionConfig>;

const attack = {
  category: 'attack',
  targetsOpponent: true,
  counterable: true,
  reflectable: true,
} as const;
const defence = { category: 'defence' } as const;
const ultimateAttack = {
  category: 'ultimate',
  group: 'ultimate',
  manaCost: 0,
  chargeCost: 100,
  targetsOpponent: true,
  counterable: false,
  reflectable: false,
} as const;

/** Burning: ticks at the end of the next two rounds (expiresAfterRound = R + 2). */
const BURNING: StatusApplication = { status: 'burning', durationRounds: 2 };
const SOAKED: StatusApplication = { status: 'soaked', durationRounds: 1 };
const FROZEN: StatusApplication = { status: 'frozen', durationRounds: 1 };
const CURSED: StatusApplication = { status: 'cursed', durationRounds: 2 };

export const ACTIONS: Readonly<Record<ActionId, ActionConfig>> = {
  fireball: {
    ...base,
    ...attack,
    id: 'fireball',
    group: 'spell',
    element: 'fire',
    manaCost: 2,
    baseDamage: 18,
    appliesStatus: BURNING,
  },
  water_surge: {
    ...base,
    ...attack,
    id: 'water_surge',
    group: 'spell',
    element: 'water',
    manaCost: 2,
    baseDamage: 12,
    appliesStatus: SOAKED,
    cleansesCasterBurning: true,
  },
  ice_shard: {
    ...base,
    ...attack,
    id: 'ice_shard',
    group: 'spell',
    element: 'ice',
    manaCost: 2,
    baseDamage: 14,
    appliesStatus: FROZEN,
  },
  lightning_bolt: {
    ...base,
    ...attack,
    id: 'lightning_bolt',
    group: 'spell',
    element: 'lightning',
    manaCost: 3,
    baseDamage: 20,
  },
  shadow_drain: {
    ...base,
    ...attack,
    id: 'shadow_drain',
    group: 'spell',
    element: 'shadow',
    manaCost: 3,
    baseDamage: 12,
    healOnHit: 5,
  },
  stone_wall: {
    ...base,
    ...defence,
    id: 'stone_wall',
    group: 'defence',
    element: 'earth',
    manaCost: 2,
    cooldown: 1,
    shield: { amount: 16, durationRounds: 1, source: 'stone_wall' },
  },
  dodge: { ...base, ...defence, id: 'dodge', group: 'defence', element: 'none', manaCost: 2 },
  counterspell: {
    ...base,
    ...defence,
    id: 'counterspell',
    group: 'defence',
    element: 'none',
    manaCost: 3,
  },
  flame_burst: {
    ...base,
    ...attack,
    id: 'flame_burst',
    group: 'signature',
    element: 'fire',
    manaCost: 4,
    cooldown: 2,
    baseDamage: 19,
    appliesStatus: BURNING,
    signatureOf: 'pyromancer',
  },
  frost_prison: {
    ...base,
    ...attack,
    id: 'frost_prison',
    group: 'signature',
    element: 'ice',
    manaCost: 3,
    cooldown: 2,
    baseDamage: 10,
    appliesStatus: FROZEN,
    signatureOf: 'frost_witch',
  },
  chain_spark: {
    ...base,
    ...attack,
    id: 'chain_spark',
    group: 'signature',
    element: 'lightning',
    manaCost: 4,
    cooldown: 3,
    baseDamage: 22,
    signatureOf: 'stormcaller',
  },
  soul_siphon: {
    ...base,
    ...attack,
    id: 'soul_siphon',
    group: 'signature',
    element: 'shadow',
    manaCost: 4,
    cooldown: 3,
    baseDamage: 16,
    healOnHit: 6,
    signatureOf: 'necromancer',
  },
  mountain_guard: {
    ...base,
    ...defence,
    id: 'mountain_guard',
    group: 'signature',
    element: 'earth',
    manaCost: 3,
    cooldown: 3,
    shield: { amount: 14, durationRounds: 1, source: 'mountain_guard' },
    signatureOf: 'earth_guardian',
  },
  shadow_curse: {
    ...base,
    ...attack,
    id: 'shadow_curse',
    group: 'signature',
    element: 'shadow',
    manaCost: 3,
    cooldown: 2,
    baseDamage: 8,
    appliesStatus: CURSED,
    signatureOf: 'shadow_mage',
  },
  lallu_defence: {
    ...base,
    ...defence,
    id: 'lallu_defence',
    group: 'golu_special',
    element: 'earth',
    manaCost: 3,
    cooldown: 3,
    shield: { amount: 20, durationRounds: 1, source: 'lallu_defence' },
  },
  billi_summon: {
    ...base,
    id: 'billi_summon',
    group: 'golu_special',
    element: 'none',
    manaCost: 3,
    cooldown: 4,
    // Savita Billi slashes the opponent (counterable, dodgeable, reflectable) and always buffs the owner.
    // Category stays 'utility' for prediction purposes (COMBAT_RULES §17.4).
    targetsOpponent: true,
    counterable: true,
    reflectable: true,
    baseDamage: BILLI_SLASH_DAMAGE,
  },
  khushi_steal: {
    ...base,
    ...attack,
    id: 'khushi_steal',
    group: 'golu_special',
    element: 'none',
    manaCost: 2,
    cooldown: 3,
    baseDamage: 6,
    manaSteal: 2,
  },
  banka_yadav: {
    ...base,
    ...ultimateAttack,
    id: 'banka_yadav',
    element: 'none',
    baseDamage: 36,
  },
  decoy_spell: {
    ...base,
    id: 'decoy_spell',
    group: 'bluff',
    element: 'none',
    manaCost: 1,
    cooldown: 2,
  },
  fake_ultimate: {
    ...base,
    id: 'fake_ultimate',
    category: 'ultimate',
    group: 'bluff',
    element: 'none',
    manaCost: 1,
    cooldown: 3,
    requiresCharge: true,
  },
  spell_reflection: {
    ...base,
    ...defence,
    id: 'spell_reflection',
    group: 'bluff',
    element: 'none',
    manaCost: 3,
    cooldown: 3,
  },
  inferno: {
    ...base,
    ...ultimateAttack,
    id: 'inferno',
    element: 'fire',
    baseDamage: 28,
    appliesStatus: BURNING,
    signatureOf: 'pyromancer',
  },
  absolute_zero: {
    ...base,
    ...ultimateAttack,
    id: 'absolute_zero',
    element: 'ice',
    baseDamage: 22,
    appliesStatus: FROZEN,
    signatureOf: 'frost_witch',
  },
  thunder_god: {
    ...base,
    ...ultimateAttack,
    id: 'thunder_god',
    element: 'lightning',
    baseDamage: 30,
    signatureOf: 'stormcaller',
  },
  deaths_embrace: {
    ...base,
    ...ultimateAttack,
    id: 'deaths_embrace',
    element: 'shadow',
    baseDamage: 24,
    healOnHit: 12,
    signatureOf: 'necromancer',
  },
  titans_bulwark: {
    ...base,
    id: 'titans_bulwark',
    category: 'ultimate',
    group: 'ultimate',
    element: 'earth',
    manaCost: 0,
    chargeCost: 100,
    selfHeal: 6,
    shield: { amount: 20, durationRounds: 1, source: 'titans_bulwark' },
    signatureOf: 'earth_guardian',
  },
  shadow_feint: {
    ...base,
    ...ultimateAttack,
    id: 'shadow_feint',
    element: 'shadow',
    baseDamage: 24,
    ignoresDodge: true,
    appliesStatus: CURSED,
    signatureOf: 'shadow_mage',
  },
};

/**
 * Shield "for 2 rounds" means active in the cast round R and R+1: expiresAfterRound = R + durationRounds
 * where durationRounds = 1 (see COMBAT_RULES §14.3).
 */

export interface CharacterConfig {
  id: CharacterId;
  signature: ActionId;
  /** Character ultimate (costs 100 charge, §15.4). */
  ultimate: ActionId;
  passive: PassiveId;
}

export const CHARACTERS: Readonly<Record<CharacterId, CharacterConfig>> = {
  pyromancer: {
    id: 'pyromancer',
    signature: 'flame_burst',
    ultimate: 'inferno',
    passive: 'rising_flames',
  },
  frost_witch: {
    id: 'frost_witch',
    signature: 'frost_prison',
    ultimate: 'absolute_zero',
    passive: 'frozen_focus',
  },
  stormcaller: {
    id: 'stormcaller',
    signature: 'chain_spark',
    ultimate: 'thunder_god',
    passive: 'charged_energy',
  },
  necromancer: {
    id: 'necromancer',
    signature: 'soul_siphon',
    ultimate: 'deaths_embrace',
    passive: 'soul_harvest',
  },
  earth_guardian: {
    id: 'earth_guardian',
    signature: 'mountain_guard',
    ultimate: 'titans_bulwark',
    passive: 'unbreakable',
  },
  shadow_mage: {
    id: 'shadow_mage',
    signature: 'shadow_curse',
    ultimate: 'shadow_feint',
    passive: 'elusive_presence',
  },
};

/** Passive numbers (COMBAT_RULES §15.3). */
export const PASSIVES = {
  rising_flames: { maxHeat: 2, damagePerHeat: 1 },
  frozen_focus: { extraFrozenRounds: 1, bonusVsFrozen: 3 },
  charged_energy: { maxCharge: 3, bonusAtFullCharge: 8 },
  soul_harvest: { maxSouls: 3, damageThreshold: 10, healPerSoul: 1 },
  unbreakable: {
    stoneWallShield: 18,
    healthThreshold: 30,
    emergencyShield: 4,
    emergencyShieldDurationRounds: 1,
  },
  elusive_presence: { dodgeRefund: 1, attackBonus: 4 },
} as const;

/** Prediction numbers (COMBAT_RULES §15.5). */
export const PREDICTION = {
  /** Free Read (§17.2): attaching a guess costs no extra mana. */
  surcharge: 0,
  manaReward: 1,
  chargeReward: 10,
  /** No lockout after a wrong/foiled guess (§17.2). */
  lockoutRounds: 0,
} as const;

/** Bluff numbers (COMBAT_RULES §15.6). */
export const BLUFFS = {
  decoyShield: 8,
  decoyShieldDurationRounds: 1,
  fakeUltimateDrain: 2,
  fakeUltimateGain: 2,
  reflectionFraction: 0.5,
} as const;

export const INTERACTIONS = {
  /** Cursed halves the next heal. */
  curseHealMultiplier: 0.5,
  billiGuardReduction: 6,
  burnTickDamage: 3,
} as const;

export interface BilliOutcomeConfig {
  id: BilliOutcome;
  heal: number;
  shield: { amount: number; durationRounds: number } | null;
  setsGuard: boolean;
}

/** Order matters: the random source indexes this list. */
export const BILLI_OUTCOME_TABLE: readonly BilliOutcomeConfig[] = [
  { id: 'heal_8', heal: 8, shield: null, setsGuard: false },
  { id: 'shield_10', heal: 0, shield: { amount: 10, durationRounds: 1 }, setsGuard: false },
  { id: 'reduce_next_attack_6', heal: 0, shield: null, setsGuard: true },
];

/** Spellbook draft (COMBAT_RULES §16.2). */
export const DRAFT_POOL: readonly ActionId[] = [
  'fireball',
  'water_surge',
  'ice_shard',
  'lightning_bolt',
  'shadow_drain',
  'stone_wall',
  'dodge',
  'counterspell',
  'lallu_defence',
  'billi_summon',
  'khushi_steal',
  'decoy_spell',
  'fake_ultimate',
  'spell_reflection',
];
export const DRAFT_PICK_COUNT = 7;

/** One recommended seven-card spellbook per character. */
export const DEFAULT_SPELLBOOKS: Readonly<Record<CharacterId, readonly ActionId[]>> = {
  pyromancer: [
    'fireball',
    'water_surge',
    'lightning_bolt',
    'stone_wall',
    'dodge',
    'counterspell',
    'decoy_spell',
  ],
  frost_witch: [
    'ice_shard',
    'fireball',
    'water_surge',
    'stone_wall',
    'dodge',
    'counterspell',
    'spell_reflection',
  ],
  stormcaller: [
    'lightning_bolt',
    'water_surge',
    'fireball',
    'stone_wall',
    'dodge',
    'counterspell',
    'decoy_spell',
  ],
  necromancer: [
    'shadow_drain',
    'fireball',
    'ice_shard',
    'stone_wall',
    'dodge',
    'counterspell',
    'billi_summon',
  ],
  earth_guardian: [
    'fireball',
    'lightning_bolt',
    'ice_shard',
    'dodge',
    'counterspell',
    'lallu_defence',
    'khushi_steal',
  ],
  shadow_mage: [
    'shadow_drain',
    'fireball',
    'lightning_bolt',
    'stone_wall',
    'dodge',
    'counterspell',
    'fake_ultimate',
  ],
};

/**
 * True for exactly 7 distinct draft-pool actions and a known character (COMBAT_RULES §16.2).
 * The character is optional (`isValidLoadout(picks)`): the pool is the same for everyone.
 */
export function isValidLoadout(characterId: CharacterId, picks: readonly ActionId[]): boolean;
export function isValidLoadout(picks: readonly ActionId[]): boolean;
export function isValidLoadout(
  first: CharacterId | readonly ActionId[],
  second?: readonly ActionId[],
): boolean {
  let picks: readonly ActionId[];
  if (typeof first === 'string') {
    if (!(first in CHARACTERS)) return false;
    picks = second ?? [];
  } else {
    picks = first;
  }
  const list: readonly unknown[] = Array.isArray(picks) ? (picks as unknown[]) : [];
  if (list.length !== DRAFT_PICK_COUNT || new Set(list).size !== list.length) return false;
  return list.every((a) => DRAFT_POOL.includes(a as ActionId));
}

/** The full hand: signature, character ultimate, Banka Yadav, then the seven picks. */
export function buildLoadout(characterId: CharacterId, picks: readonly ActionId[]): ActionId[] {
  const c = CHARACTERS[characterId];
  return [c.signature, c.ultimate, 'banka_yadav', ...picks];
}

/** Internal turn-timer action (COMBAT_RULES §16.6). Not part of `ACTIONS`. */
export const HESITATE_CONFIG: ActionConfig = {
  ...base,
  id: 'hesitate' as unknown as ActionId, // widened on purpose: see COMBAT_RULES §16.8 item 9
  group: 'bluff',
  element: 'none',
  manaCost: 0,
};

/** Config lookup that also understands the internal `hesitate` action. */
export function getRoundActionConfig(id: RoundActionId): ActionConfig {
  return id === 'hesitate' ? HESITATE_CONFIG : ACTIONS[id];
}

import type { CharacterId } from '@golu/combat-engine';

/**
 * DISPLAY-ONLY stat pips (0-5) for the roster screen. This is flavour for the player, derived by
 * hand from each character's role. It is never read by any rule: the combat engine is the only
 * source of truth for damage, shields and cooldowns.
 */
export interface StatPips {
  attack: number;
  defence: number;
  control: number;
  sustain: number;
}

export const CHARACTER_STAT_PIPS: Readonly<Record<CharacterId, StatPips>> = {
  pyromancer: { attack: 5, defence: 2, control: 2, sustain: 1 },
  frost_witch: { attack: 3, defence: 3, control: 5, sustain: 2 },
  stormcaller: { attack: 5, defence: 1, control: 3, sustain: 1 },
  necromancer: { attack: 2, defence: 2, control: 3, sustain: 5 },
  earth_guardian: { attack: 2, defence: 5, control: 2, sustain: 3 },
  shadow_mage: { attack: 3, defence: 2, control: 4, sustain: 2 },
};

export const STAT_LABELS: readonly { key: keyof StatPips; label: string }[] = [
  { key: 'attack', label: 'Attack' },
  { key: 'defence', label: 'Defence' },
  { key: 'control', label: 'Control' },
  { key: 'sustain', label: 'Sustain' },
];
export const MAX_PIPS = 5;

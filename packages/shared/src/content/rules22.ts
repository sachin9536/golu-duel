/**
 * Display content for rules 2.2.0 (COMBAT_RULES §17): Free Read, Overdrive and Savita Billi's slash.
 * Numbers come from the engine config; edit text here, never in components.
 */
import { BILLI_SLASH_DAMAGE, OVERDRIVE, PREDICTION } from '@golu/combat-engine';

export const FREE_READ_DISPLAY = {
  name: 'Free Read',
  summary: `Guess the opponent's action category for free. Right: +${PREDICTION.manaReward} mana and +${PREDICTION.chargeReward} charge. Wrong: nothing lost.`,
} as const;

export const OVERDRIVE_DISPLAY = {
  name: 'Overdrive',
  glyph: '🔥',
  color: '#ff5a1f',
  /** Percent of max health at or below which Overdrive is active. */
  thresholdPercent: Math.round(OVERDRIVE.healthFraction * 100),
  summary: `At ${Math.round(OVERDRIVE.healthFraction * 100)}% health or less you gain +${OVERDRIVE.bonusMana} extra mana at the start of every round.`,
} as const;

export const BILLI_SLASH_DISPLAY = {
  name: 'Savita Billi slash',
  damage: BILLI_SLASH_DAMAGE,
  summary: `Savita Billi slashes for ${BILLI_SLASH_DAMAGE}. The boon always lands, even if the slash is dodged, countered or reflected.`,
  slash: {
    landed: 'Savita Billi slashes!',
    dodged: 'Savita Billi’s slash is dodged',
    countered: 'Savita Billi’s slash is countered',
    reflected: 'Savita Billi’s slash is reflected back',
  },
} as const;

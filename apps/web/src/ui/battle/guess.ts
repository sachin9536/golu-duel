/**
 * Free Read (COMBAT_RULES §17.2). After Lock In the guess window always opens: guessing costs no
 * mana, a wrong guess costs nothing and there is no lockout, so there is no eligibility check any
 * more. This is the one place for the player-facing wording; numbers come from the engine config
 * and the real reward is whatever the resolution events say.
 */
import { PREDICTION } from '@golu/combat-engine';
import { FREE_READ_DISPLAY } from '@golu/shared';

export const FREE_READ_COPY = {
  name: FREE_READ_DISPLAY.name,
  /** Subtitle of the guess window. */
  status: (actionName: string): string =>
    `Locking in ${actionName}. ${FREE_READ_DISPLAY.name}: guessing is free.`,
  /** Reward line. */
  reward: `Correct: +${PREDICTION.manaReward} mana, +${PREDICTION.chargeReward} ultimate charge. Wrong: nothing lost.`,
  /** Info sheet paragraph. */
  rule: `Guessing the opponent's move type is free. Correct: +${PREDICTION.manaReward} mana and +${PREDICTION.chargeReward} ultimate charge. Wrong: nothing is lost, and there is no lockout.`,
} as const;

/**
 * Guess ("prediction") eligibility. The guess window only opens after Lock In, and only when the
 * player can use it: not on lockout and able to pay the action's cost plus the surcharge.
 */
import { PREDICTION } from '@golu/combat-engine';
import type { MatchView } from '@golu/shared';
import { myPlayer } from '../../state/reducer';

export type GuessEligibility =
  { offer: true; cost: number } | { offer: false; reason: 'cooldown' | 'mana'; toast: string };

export function guessEligibility(view: MatchView, manaCost: number): GuessEligibility {
  const combat = myPlayer(view)?.combat;
  const readyOn = combat?.predictionReadyOnRound ?? 1;
  if (readyOn > view.round)
    return {
      offer: false,
      reason: 'cooldown',
      toast: `Guess on cooldown, back in round ${readyOn}`,
    };
  const cost = manaCost + PREDICTION.surcharge;
  if ((combat?.mana ?? 0) < cost)
    return { offer: false, reason: 'mana', toast: 'Not enough mana to guess' };
  return { offer: true, cost };
}

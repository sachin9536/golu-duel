import type { MatchSummary, MatchView, Slot } from '@golu/shared';

export type OutcomeKind = 'win' | 'loss' | 'draw' | 'cancelled';

export interface OutcomeDescription {
  kind: OutcomeKind;
  headline: string;
  detail: string;
}

/** Wording for the Result screen. Uses the server's outcome (MatchView first, then summary). */
export function describeOutcome(
  match: MatchView,
  summary: MatchSummary | null,
  names: readonly [string, string],
): OutcomeDescription {
  const mySlot: Slot = match.yourSlot;
  const o = match.outcome;
  let winner: Slot | null = null;
  let reason: 'knockout' | 'forfeit' | 'draw' | 'cancelled' = 'knockout';
  if (o) {
    if (o.kind === 'win') {
      winner = o.winnerSlot;
      reason = o.reason;
    } else reason = o.kind === 'draw' ? 'draw' : 'cancelled';
  } else if (summary) {
    if (summary.isDraw) reason = 'draw';
    else if (summary.winnerSlot !== null) {
      winner = summary.winnerSlot;
      reason = summary.endReason === 'forfeit' ? 'forfeit' : 'knockout';
    } else reason = 'cancelled';
  }
  if (reason === 'draw') {
    return {
      kind: 'draw',
      headline: 'It’s a draw!',
      detail: 'Both wizards fell in the same round.',
    };
  }
  if (winner === null) {
    return { kind: 'cancelled', headline: 'Match cancelled', detail: 'No winner was recorded.' };
  }
  const youWon = winner === mySlot;
  const loserName = names[winner === 1 ? 1 : 0];
  const winnerName = names[winner - 1];
  if (reason === 'forfeit') {
    return youWon
      ? { kind: 'win', headline: 'You win!', detail: `${loserName} forfeited the match.` }
      : { kind: 'loss', headline: 'You forfeited', detail: `${winnerName} wins by forfeit.` };
  }
  return youWon
    ? { kind: 'win', headline: 'Victory!', detail: `You defeated ${loserName}.` }
    : { kind: 'loss', headline: 'Defeat', detail: `${winnerName} won this one.` };
}

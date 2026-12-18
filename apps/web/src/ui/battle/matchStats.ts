/** Derived from authoritative events only; nothing here is invented or estimated. */
import { ACTIONS, type CombatEvent, type PlayerIndex } from '@golu/combat-engine';
import type { MatchSummaryPlayer, RoundResolutionView } from '@golu/shared';

export interface PredictionStats {
  made: number;
  correct: number;
}

/** Predictions per player index, counted from ACTION_REVEALED / PREDICTION_RESOLVED events. */
export function predictionStats(
  rounds: readonly RoundResolutionView[],
): readonly [PredictionStats, PredictionStats] {
  const out: [PredictionStats, PredictionStats] = [
    { made: 0, correct: 0 },
    { made: 0, correct: 0 },
  ];
  for (const r of rounds) {
    for (const e of r.events) {
      if (e.type === 'ACTION_REVEALED' && e.prediction !== null) out[e.player].made += 1;
      if (e.type === 'PREDICTION_RESOLVED' && e.correct) out[e.player].correct += 1;
    }
  }
  return out;
}

/** Number of bluff actions (Decoy, Fake Ultimate, Spell Reflection) used, from the match summary. */
export function bluffsUsed(p: Pick<MatchSummaryPlayer, 'actionCounts'>): number {
  let n = 0;
  for (const [id, count] of Object.entries(p.actionCounts)) {
    if (id in ACTIONS && ACTIONS[id as keyof typeof ACTIONS].group === 'bluff') n += count;
  }
  return n;
}

export interface RoundEventNote {
  round: number;
  event: Extract<CombatEvent, { type: 'ROUND_EVENT' }>['event'];
}

export function roundEventsOf(rounds: readonly RoundResolutionView[]): RoundEventNote[] {
  const seen = new Set<number>();
  const out: RoundEventNote[] = [];
  for (const r of rounds)
    for (const e of r.events)
      if (e.type === 'ROUND_EVENT' && !seen.has(e.round)) {
        seen.add(e.round);
        out.push({ round: e.round, event: e.event });
      }
  return out.sort((a, b) => a.round - b.round);
}

export type { PlayerIndex };

/**
 * Per-match awards (COMBAT_RULES §17.5). Pure: derives 0-3 awards from the engine's per-player stats.
 * Only awards that actually happened are returned: a tie or a zero value never earns one.
 */
import type { MatchOutcome, PlayerIndex, PlayerStats } from '@golu/combat-engine';

export type AwardId =
  'biggest_scam' | 'brain_read' | 'savitas_favorite' | 'zero_chill' | 'clutch_survivor';

export interface Award {
  id: AwardId;
  title: string;
  /** Short funny one-liner that includes the number behind the award. */
  subtitle: string;
  /** Player slot that earned it (1 or 2). */
  slot: 1 | 2;
  /** The number behind the award (damage avoided, guesses, summons, ...). */
  value: number;
}

/** The stats the awards need (a subset of the engine's PlayerStats). */
export type AwardStats = Pick<
  PlayerStats,
  | 'damageDealt'
  | 'damageBlocked'
  | 'damageReflected'
  | 'manaStolen'
  | 'correctGuesses'
  | 'billiSummons'
  | 'defenceActionsPlayed'
  | 'minHealthReached'
  | 'overdriveRounds'
>;

export const MAX_AWARDS = 3;
/** Survived with at most this much health left (absolute, both modes). */
export const CLUTCH_HEALTH = 15;

export const AWARD_TITLES: Readonly<Record<AwardId, string>> = {
  biggest_scam: 'Biggest Scam',
  brain_read: 'Brain Read',
  savitas_favorite: "Savita Billi's Favorite",
  zero_chill: 'Zero Chill',
  clutch_survivor: 'Clutch Survivor',
};

/** Priority when more than MAX_AWARDS were earned: the rarest feats first. */
const PRIORITY: readonly AwardId[] = [
  'clutch_survivor',
  'brain_read',
  'biggest_scam',
  'savitas_favorite',
  'zero_chill',
];

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The player with the strictly higher value (null on a tie or when the best is not above `floor`). */
function strictLeader(values: readonly [number, number], floor = 0): PlayerIndex | null {
  if (values[0] === values[1]) return null;
  const best: PlayerIndex = values[0] > values[1] ? 0 : 1;
  return values[best] > floor ? best : null;
}

export function computeAwards(
  stats: readonly [AwardStats, AwardStats],
  outcome: MatchOutcome | null,
): Award[] {
  const earned = new Map<AwardId, Award>();
  const give = (id: AwardId, who: PlayerIndex, value: number, subtitle: string): void => {
    earned.set(id, { id, title: AWARD_TITLES[id], subtitle, slot: who === 0 ? 1 : 2, value });
  };

  if (outcome?.kind === 'win') {
    const w = outcome.winner;
    const s = stats[w];
    if (s.minHealthReached <= CLUTCH_HEALTH) {
      give(
        'clutch_survivor',
        w,
        s.minHealthReached,
        `Survived at ${s.minHealthReached} HP and refused to lie down.`,
      );
    } else if (s.overdriveRounds > 0) {
      give(
        'clutch_survivor',
        w,
        s.overdriveRounds,
        `Won after ${plural(s.overdriveRounds, 'Overdrive round', 'Overdrive rounds')}. Panic is a strategy.`,
      );
    }
  }

  const guesses = strictLeader([stats[0].correctGuesses, stats[1].correctGuesses]);
  if (guesses !== null) {
    const n = stats[guesses].correctGuesses;
    give('brain_read', guesses, n, `Read their mind ${plural(n, 'time', 'times')}. Rude.`);
  }

  const scam = (s: AwardStats): number => s.damageBlocked + s.damageReflected + s.manaStolen;
  const scammer = strictLeader([scam(stats[0]), scam(stats[1])]);
  if (scammer !== null) {
    const n = scam(stats[scammer]);
    give('biggest_scam', scammer, n, `${n} worth of blocked, reflected and stolen. Nice try, pal.`);
  }

  const cat = strictLeader([stats[0].billiSummons, stats[1].billiSummons]);
  if (cat !== null) {
    const n = stats[cat].billiSummons;
    give(
      'savitas_favorite',
      cat,
      n,
      `Summoned Savita Billi ${plural(n, 'time', 'times')}. The cat has chosen.`,
    );
  }

  const dealer = strictLeader([stats[0].damageDealt, stats[1].damageDealt]);
  if (dealer !== null) {
    const other: PlayerIndex = dealer === 0 ? 1 : 0;
    const mine = stats[dealer];
    if (mine.defenceActionsPlayed < stats[other].defenceActionsPlayed) {
      give(
        'zero_chill',
        dealer,
        mine.damageDealt,
        `${mine.damageDealt} damage with just ${plural(mine.defenceActionsPlayed, 'defence card', 'defence cards')}. Chill is for fridges.`,
      );
    }
  }

  return PRIORITY.flatMap((id) => {
    const a = earned.get(id);
    return a ? [a] : [];
  }).slice(0, MAX_AWARDS);
}

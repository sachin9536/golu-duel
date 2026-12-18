/** Pure leaderboard computation (no I/O). Inputs are completed matches only. */
import { ACTIONS, ACTION_IDS, type ActionId, type CharacterId } from '@golu/combat-engine';
import type { LeaderboardView, PlayerLeaderboardEntry, Slot } from '@golu/shared';

export interface StatsUser {
  userId: string;
  displayName: string;
  slot: Slot;
}

export interface StatsMatchPlayer {
  userId: string;
  characterId: CharacterId | null;
  damageDealt: number;
  actionCounts: Partial<Record<ActionId, number>>;
}

export interface StatsMatch {
  matchId: string;
  completedAt: Date;
  isDraw: boolean;
  winnerUserId: string | null;
  players: StatsMatchPlayer[];
}

const SPECIAL_ACTIONS: readonly ActionId[] = ACTION_IDS.filter(
  (id) => ACTIONS[id].group === 'golu_special' || ACTIONS[id].group === 'ultimate',
);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function chronological(matches: readonly StatsMatch[]): StatsMatch[] {
  return [...matches].sort(
    (a, b) =>
      a.completedAt.getTime() - b.completedAt.getTime() || a.matchId.localeCompare(b.matchId),
  );
}

export function computeLeaderboard(
  users: readonly StatsUser[],
  matches: readonly StatsMatch[],
): LeaderboardView {
  const ordered = chronological(matches);
  const entries: PlayerLeaderboardEntry[] = [...users]
    .sort((a, b) => a.slot - b.slot)
    .map((user) => {
      let wins = 0;
      let losses = 0;
      let draws = 0;
      let longest = 0;
      let current = 0;
      let damage = 0;
      const charCounts = new Map<CharacterId, { count: number; last: number }>();
      const specials = new Map<ActionId, number>();

      ordered.forEach((m, index) => {
        const me = m.players.find((p) => p.userId === user.userId);
        if (!me) return;
        if (m.isDraw || m.winnerUserId === null) {
          draws++;
          current = 0;
        } else if (m.winnerUserId === user.userId) {
          wins++;
          current++;
          longest = Math.max(longest, current);
        } else {
          losses++;
          current = 0;
        }
        damage += me.damageDealt;
        if (me.characterId) {
          const prev = charCounts.get(me.characterId);
          charCounts.set(me.characterId, { count: (prev?.count ?? 0) + 1, last: index });
        }
        for (const id of SPECIAL_ACTIONS) {
          const n = me.actionCounts[id] ?? 0;
          if (n > 0) specials.set(id, (specials.get(id) ?? 0) + n);
        }
      });

      let favourite: CharacterId | null = null;
      let best: { count: number; last: number } | null = null;
      for (const [id, v] of charCounts) {
        if (!best || v.count > best.count || (v.count === best.count && v.last > best.last)) {
          favourite = id;
          best = v;
        }
      }
      let mostUsed: ActionId | null = null;
      let mostCount = 0;
      for (const id of SPECIAL_ACTIONS) {
        const n = specials.get(id) ?? 0;
        if (n > mostCount) {
          mostCount = n;
          mostUsed = id;
        }
      }
      const total = wins + losses + draws;
      return {
        userId: user.userId,
        displayName: user.displayName,
        slot: user.slot,
        wins,
        losses,
        draws,
        totalMatches: total,
        winPercentage: total === 0 ? 0 : round1((wins / total) * 100),
        longestWinStreak: longest,
        currentWinStreak: current,
        totalDamageDealt: damage,
        favouriteCharacter: favourite,
        mostUsedSpecial: mostUsed,
      };
    });
  return { players: entries, totalCompletedMatches: matches.length };
}

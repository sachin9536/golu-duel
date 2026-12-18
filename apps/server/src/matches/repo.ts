/** Drizzle queries for matches. All functions accept a Db or a transaction. */
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import type { NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import type { CombatEvent } from '@golu/combat-engine';
import { isCatSkin, type CatSkin, type Slot } from '@golu/shared';
import {
  matchEvents,
  matchPlayers,
  matchRounds,
  matches,
  playerProfiles,
  users,
} from '../db/schema.js';
import type * as schema from '../db/schema.js';
import { parseEvents } from './guards.js';

export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export type MatchRow = typeof matches.$inferSelect;
export type MatchPlayerRow = typeof matchPlayers.$inferSelect;
export type RoundRow = typeof matchRounds.$inferSelect;

export interface UserInfo {
  id: string;
  username: string;
  slot: Slot;
  displayName: string;
  avatarId: string;
  catSkin: CatSkin;
}

export interface MatchBundle {
  match: MatchRow;
  players: MatchPlayerRow[];
  /** Both provisioned users. */
  users: UserInfo[];
  /** The current round's row (null in setup / before the first round). */
  round: RoundRow | null;
  /** Latest resolved round with its ordered events. */
  lastResolved: { round: number; events: CombatEvent[] } | null;
}

export function toSlot(n: number): Slot {
  if (n === 1 || n === 2) return n;
  throw new Error('Invalid slot');
}

/** The cosmetic cat skin stored in profile settings (default 'classic'). */
export function catSkinOf(settings: unknown): CatSkin {
  if (typeof settings === 'object' && settings !== null && 'catSkin' in settings) {
    if (isCatSkin(settings.catSkin)) return settings.catSkin;
  }
  return 'classic';
}

export async function listUsers(ex: Executor): Promise<UserInfo[]> {
  const rows = await ex
    .select({
      id: users.id,
      username: users.username,
      slot: users.slot,
      displayName: playerProfiles.displayName,
      avatarId: playerProfiles.avatarId,
      settings: playerProfiles.settingsJson,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, users.id))
    .orderBy(asc(users.slot));
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    slot: toSlot(r.slot),
    displayName: r.displayName ?? r.username,
    avatarId: r.avatarId ?? 'default',
    catSkin: catSkinOf(r.settings),
  }));
}

export async function findOpenMatch(ex: Executor): Promise<MatchRow | undefined> {
  const [row] = await ex
    .select()
    .from(matches)
    .where(inArray(matches.status, ['setup', 'active']))
    .limit(1);
  return row;
}

export async function findOpenMatchIdForUser(
  ex: Executor,
  userId: string,
): Promise<string | undefined> {
  const [row] = await ex
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(matchPlayers, eq(matchPlayers.matchId, matches.id))
    .where(and(inArray(matches.status, ['setup', 'active']), eq(matchPlayers.userId, userId)))
    .limit(1);
  return row?.id;
}

export async function lockMatch(tx: Executor, matchId: string): Promise<MatchRow | undefined> {
  const [row] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('update');
  return row;
}

export function getPlayers(ex: Executor, matchId: string): Promise<MatchPlayerRow[]> {
  return ex
    .select()
    .from(matchPlayers)
    .where(eq(matchPlayers.matchId, matchId))
    .orderBy(asc(matchPlayers.slot));
}

export async function lockRound(
  tx: Executor,
  matchId: string,
  roundNumber: number,
): Promise<RoundRow | undefined> {
  const [row] = await tx
    .select()
    .from(matchRounds)
    .where(and(eq(matchRounds.matchId, matchId), eq(matchRounds.roundNumber, roundNumber)))
    .for('update');
  return row;
}

export async function loadBundle(ex: Executor, matchId: string): Promise<MatchBundle | null> {
  const [match] = await ex.select().from(matches).where(eq(matches.id, matchId));
  if (!match) return null;
  const [players, allUsers, rounds] = await Promise.all([
    getPlayers(ex, matchId),
    listUsers(ex),
    ex
      .select()
      .from(matchRounds)
      .where(eq(matchRounds.matchId, matchId))
      .orderBy(desc(matchRounds.roundNumber))
      .limit(2),
  ]);
  const round = rounds.find((r) => r.roundNumber === match.currentRound) ?? null;
  const resolved = rounds.find((r) => r.phase === 'resolved') ?? null;
  let lastResolved: MatchBundle['lastResolved'] = null;
  if (resolved) {
    const rows = await ex
      .select({ payload: matchEvents.payloadJson })
      .from(matchEvents)
      .where(
        and(eq(matchEvents.matchId, matchId), eq(matchEvents.roundNumber, resolved.roundNumber)),
      )
      .orderBy(asc(matchEvents.sequenceNumber));
    lastResolved = {
      round: resolved.roundNumber,
      events: parseEvents(rows.map((r) => r.payload)),
    };
  }
  return { match, players, users: allUsers, round, lastResolved };
}

/** Completed matches, newest first, as bundles without round/event data (history lists). */
export async function listCompletedMatches(
  ex: Executor,
  opts: { limit: number; before?: Date },
): Promise<Array<{ match: MatchRow; players: MatchPlayerRow[] }>> {
  const conditions = [eq(matches.status, 'completed')];
  if (opts.before) conditions.push(lt(matches.completedAt, opts.before));
  const rows = await ex
    .select()
    .from(matches)
    .where(and(...conditions))
    .orderBy(desc(matches.completedAt), desc(matches.id))
    .limit(opts.limit);
  if (rows.length === 0) return [];
  const players = await ex
    .select()
    .from(matchPlayers)
    .where(
      inArray(
        matchPlayers.matchId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(matchPlayers.slot));
  return rows.map((match) => ({
    match,
    players: players.filter((p) => p.matchId === match.id),
  }));
}

export async function listAllCompleted(
  ex: Executor,
): Promise<Array<{ match: MatchRow; players: MatchPlayerRow[] }>> {
  const rows = await ex.select().from(matches).where(eq(matches.status, 'completed'));
  if (rows.length === 0) return [];
  const players = await ex
    .select()
    .from(matchPlayers)
    .where(
      inArray(
        matchPlayers.matchId,
        rows.map((r) => r.id),
      ),
    );
  return rows.map((match) => ({ match, players: players.filter((p) => p.matchId === match.id) }));
}

export async function loadRoundLog(
  ex: Executor,
  matchId: string,
): Promise<Array<{ round: number; events: CombatEvent[] }>> {
  const rows = await ex
    .select({
      round: matchEvents.roundNumber,
      payload: matchEvents.payloadJson,
    })
    .from(matchEvents)
    .where(eq(matchEvents.matchId, matchId))
    .orderBy(asc(matchEvents.roundNumber), asc(matchEvents.sequenceNumber));
  const byRound = new Map<number, unknown[]>();
  for (const r of rows) {
    const list = byRound.get(r.round) ?? [];
    list.push(r.payload);
    byRound.set(r.round, list);
  }
  return [...byRound.entries()].map(([round, payloads]) => ({
    round,
    events: parseEvents(payloads),
  }));
}

export async function latestCompletedMatchId(ex: Executor): Promise<string | null> {
  const [row] = await ex
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.status, 'completed'))
    .orderBy(desc(matches.completedAt), desc(matches.id))
    .limit(1);
  return row?.id ?? null;
}

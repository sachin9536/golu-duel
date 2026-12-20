/**
 * Match service: every mutation runs under an in-process per-match mutex AND a DB transaction
 * that locks the match row (SELECT ... FOR UPDATE) and checks state_version (D-027).
 * Methods throw ServiceError for expected failures and return the ack data plus the events to
 * broadcast AFTER the transaction committed.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { and, asc, eq, lte } from 'drizzle-orm';
import {
  ARENA_POOL,
  DEFAULT_SPELLBOOKS,
  RULES_VERSION,
  createInitialState,
  createRecordingRandom,
  createSeededRandom,
  resolveRound,
  startNextRound,
  isValidLoadout,
  validateAction,
  type ActionId,
  type ArenaId,
  type CombatEvent,
  type MatchOptions,
  type MatchState,
  type RoundSubmission,
} from '@golu/combat-engine';
import {
  MANUAL_PHRASE_IDS,
  PHRASE_BY_ID,
  type ActionAck,
  type ActionSubmitPayload,
  type CharacterSelectPayload,
  type LeaderboardView,
  type LobbySnapshot,
  type LobbyState,
  type MatchCreatePayload,
  type MatchDetail,
  type MatchSummary,
  type MatchView,
  type PlayerReadyPayload,
  type PublicUser,
  type Slot,
  type TauntBroadcast,
  type TauntSendPayload,
  type CatPetPayload,
} from '@golu/shared';
import type { Db } from '../db/client.js';
import { matchEvents, matchPlayers, matchRounds, matches, playerTaunts } from '../db/schema.js';
import { ServiceError } from './errors.js';
import {
  isArenaId,
  isCharacterId,
  parseLoadout,
  parseMatchOptions,
  parseMatchState,
  parseStoredAction,
  parseSubmittedAction,
} from './guards.js';
import { KeyedMutex } from './mutex.js';
import { outbound, type Done, type Effects, type Outbound } from './outbound.js';
import {
  findOpenMatch,
  findOpenMatchIdForUser,
  getPlayers,
  latestCompletedMatchId,
  listAllCompleted,
  listCompletedMatches,
  listUsers,
  loadBundle,
  loadRoundLog,
  lockMatch,
  lockRound,
  toSlot,
  type Executor,
  type MatchBundle,
  type MatchPlayerRow,
  type MatchRow,
  type RoundRow,
} from './repo.js';
import { computeLeaderboard, type StatsMatch } from './stats.js';
import {
  buildLobbyState,
  buildMatchDetail,
  buildMatchSummary,
  buildMatchView,
  toPublicUser,
  toResolutionView,
  type ViewContext,
} from './views.js';
import { parseActionCounts } from './guards.js';

export interface Actor {
  id: string;
  slot: Slot;
}

export interface MatchServiceDeps {
  db: Db;
  isOnline: (userId: string) => boolean;
  /** Injectable clock (turn-timer deadlines). Defaults to the system clock. */
  now?: () => Date;
}

const LOBBY_KEY = 'lobby';
const matchKey = (id: string): string => `match:${id}`;

function isUniqueViolation(err: unknown): boolean {
  let cur: unknown = err;
  for (let depth = 0; depth < 4 && typeof cur === 'object' && cur !== null; depth++) {
    if ('code' in cur && cur.code === '23505') return true;
    cur = 'cause' in cur ? cur.cause : undefined;
  }
  return false;
}

const idx = (slot: Slot): 0 | 1 => (slot === 1 ? 0 : 1);

/** Server-side arena pick using the OS CSPRNG (D-047). Never client-influenced. */
function pickArena(): ArenaId {
  const arena = ARENA_POOL[randomInt(ARENA_POOL.length)];
  if (arena === undefined) throw new Error('Arena pool is empty');
  return arena;
}

/** Minimum time between two cosmetic cat pets from one user. */
const CAT_PET_MIN_GAP_MS = 350;

export class MatchService {
  private readonly db: Db;
  private readonly ctx: ViewContext;
  private readonly locks = new KeyedMutex();
  private readonly now: () => Date;
  /** Last cosmetic cat pet per user (ms), for the rate limit. */
  private readonly lastPet = new Map<string, number>();

  constructor(deps: MatchServiceDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => new Date());
    this.ctx = { isOnline: deps.isOnline };
  }

  // ---------------------------------------------------------------- reads

  async lobbyState(ex: Executor = this.db): Promise<LobbyState> {
    const [allUsers, open, last] = await Promise.all([
      listUsers(ex),
      findOpenMatch(ex),
      latestCompletedMatchId(ex),
    ]);
    const players = open ? await getPlayers(ex, open.id) : [];
    return buildLobbyState(allUsers, open ? { match: open, players } : null, last, this.ctx);
  }

  async leaderboard(ex: Executor = this.db): Promise<LeaderboardView> {
    const [allUsers, completed] = await Promise.all([listUsers(ex), listAllCompleted(ex)]);
    const input: StatsMatch[] = completed.flatMap(({ match, players }) =>
      match.completedAt
        ? [
            {
              matchId: match.id,
              completedAt: match.completedAt,
              isDraw: match.isDraw,
              winnerUserId: match.winnerId,
              players: players.map((p) => ({
                userId: p.userId,
                characterId: isCharacterId(p.characterId) ? p.characterId : null,
                damageDealt: p.damageDealt,
                actionCounts: parseActionCounts(p.actionCounts),
              })),
            },
          ]
        : [],
    );
    return computeLeaderboard(
      allUsers.map((u) => ({ userId: u.id, displayName: u.displayName, slot: u.slot })),
      input,
    );
  }

  async snapshot(actor: Actor): Promise<LobbySnapshot> {
    const lobby = await this.lobbyState();
    const matchId = await findOpenMatchIdForUser(this.db, actor.id);
    const bundle = matchId ? await loadBundle(this.db, matchId) : null;
    return { lobby, match: bundle ? buildMatchView(bundle, actor.id, this.ctx) : null };
  }

  /** The open match id this user belongs to (for room membership). */
  openMatchIdFor(userId: string): Promise<string | undefined> {
    return findOpenMatchIdForUser(this.db, userId);
  }

  async history(opts: { limit: number; before?: Date }): Promise<MatchSummary[]> {
    const [allUsers, rows] = await Promise.all([
      listUsers(this.db),
      listCompletedMatches(this.db, opts),
    ]);
    return rows.map((r) => buildMatchSummary(r.match, r.players, allUsers));
  }

  async detail(matchId: string): Promise<MatchDetail | null> {
    const bundle = await loadBundle(this.db, matchId);
    if (bundle?.match.status !== 'completed') return null;
    const log = await loadRoundLog(this.db, matchId);
    return buildMatchDetail(bundle, log);
  }

  async publicUser(userId: string): Promise<PublicUser | null> {
    const u = (await listUsers(this.db)).find((x) => x.id === userId);
    return u ? toPublicUser(u) : null;
  }

  // ----------------------------------------------------------- lobby flows

  /** The deadline of a round that starts now, or null when the match has no turn timer. */
  private deadlineFor(options: MatchOptions): Date | null {
    return options.turnSeconds === null
      ? null
      : new Date(this.now().getTime() + options.turnSeconds * 1000);
  }

  createMatch(actor: Actor, payload: MatchCreatePayload = {}): Promise<Done<MatchView>> {
    const options: MatchOptions = {
      mode: payload.options?.mode ?? 'standard',
      turnSeconds: payload.options?.turnSeconds ?? null,
    };
    return this.locks.run(LOBBY_KEY, async () => {
      if (await findOpenMatch(this.db)) {
        throw new ServiceError('match_already_open', 'A match is already open');
      }
      let matchId: string;
      try {
        matchId = await this.db.transaction(async (tx) => {
          const [m] = await tx
            .insert(matches)
            .values({
              status: 'setup',
              playerOneId: actor.id,
              rulesVersion: RULES_VERSION,
              arenaId: pickArena(),
              optionsJson: options,
            })
            .returning({ id: matches.id });
          if (!m) throw new Error('match insert failed');
          await tx
            .insert(matchPlayers)
            .values({ matchId: m.id, userId: actor.id, slot: actor.slot });
          return m.id;
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ServiceError('match_already_open', 'A match is already open');
        }
        throw err;
      }
      return this.afterChange(actor, matchId, { join: true, lobby: true });
    });
  }

  joinMatch(actor: Actor, matchId: string): Promise<Done<MatchView>> {
    return this.locks.run(matchKey(matchId), async () => {
      const changed = await this.db.transaction(async (tx) => {
        const match = await lockMatch(tx, matchId);
        if (!match) throw new ServiceError('not_found', 'Match not found');
        const players = await getPlayers(tx, matchId);
        if (players.some((p) => p.userId === actor.id)) return false;
        if (match.status !== 'setup') throw new ServiceError('wrong_phase', 'Match is not open');
        if (players.length >= 2) throw new ServiceError('match_full', 'Match is full');
        await tx.insert(matchPlayers).values({ matchId, userId: actor.id, slot: actor.slot });
        await tx.update(matches).set({ playerTwoId: actor.id }).where(eq(matches.id, matchId));
        return true;
      });
      return this.afterChange(actor, matchId, { join: true, lobby: changed, broadcast: changed });
    });
  }

  leaveMatch(actor: Actor, matchId: string): Promise<Done<undefined>> {
    return this.locks.run(matchKey(matchId), async () => {
      await this.db.transaction(async (tx) => {
        const match = await lockMatch(tx, matchId);
        if (!match) throw new ServiceError('not_found', 'Match not found');
        const players = await getPlayers(tx, matchId);
        if (!players.some((p) => p.userId === actor.id)) {
          throw new ServiceError('not_in_match', 'You are not in this match');
        }
        if (match.status !== 'setup') {
          throw new ServiceError('wrong_phase', 'Only a match in setup can be left');
        }
        await tx
          .update(matches)
          .set({ status: 'abandoned', endReason: 'cancelled', completedAt: new Date() })
          .where(eq(matches.id, matchId));
      });
      const done = await this.afterChange(actor, matchId, {
        lobby: true,
        broadcast: true,
        leave: true,
      });
      return { data: undefined, effects: done.effects };
    });
  }

  selectCharacter(actor: Actor, p: CharacterSelectPayload): Promise<Done<MatchView>> {
    return this.locks.run(matchKey(p.matchId), async () => {
      await this.db.transaction(async (tx) => {
        const { me } = await this.lockSetup(tx, actor, p.matchId);
        const changed = me.characterId !== p.characterId;
        await tx
          .update(matchPlayers)
          .set({ characterId: p.characterId, ...(changed && { isReady: false }) })
          .where(and(eq(matchPlayers.matchId, p.matchId), eq(matchPlayers.userId, actor.id)));
      });
      return this.afterChange(actor, p.matchId, { broadcast: true });
    });
  }

  setReady(actor: Actor, p: PlayerReadyPayload): Promise<Done<MatchView>> {
    return this.locks.run(matchKey(p.matchId), async () => {
      const started = await this.db.transaction(async (tx) => {
        const { match, me } = await this.lockSetup(tx, actor, p.matchId);
        if (p.ready && !isCharacterId(me.characterId)) {
          throw new ServiceError(
            'not_ready_to_start',
            'Choose a character first',
            'character_required',
          );
        }
        // Spellbook (COMBAT_RULES §16.2): a sent loadout replaces the saved one; readying without
        // either uses the recommended spellbook of the chosen character.
        let loadout: ActionId[] | undefined = p.loadout;
        if (loadout !== undefined && !isValidLoadout(loadout)) {
          throw new ServiceError('invalid_payload', 'Invalid spellbook', 'invalid_loadout');
        }
        if (loadout === undefined && p.ready && parseLoadout(me.loadoutJson) === null) {
          const character = isCharacterId(me.characterId) ? me.characterId : null;
          if (character !== null) loadout = [...DEFAULT_SPELLBOOKS[character]];
        }
        await tx
          .update(matchPlayers)
          .set({ isReady: p.ready, ...(loadout !== undefined && { loadoutJson: loadout }) })
          .where(and(eq(matchPlayers.matchId, p.matchId), eq(matchPlayers.userId, actor.id)));
        const players = await getPlayers(tx, p.matchId);
        const [one, two] = [players.find((x) => x.slot === 1), players.find((x) => x.slot === 2)];
        if (
          one?.isReady &&
          two?.isReady &&
          isCharacterId(one.characterId) &&
          isCharacterId(two.characterId)
        ) {
          const options = parseMatchOptions(match.optionsJson);
          const picks = [one, two].map((row) => {
            const saved = parseLoadout(row.loadoutJson);
            if (saved === null) throw new Error('Ready player without a saved loadout');
            return saved;
          }) as [ActionId[], ActionId[]];
          const state = createInitialState([one.characterId, two.characterId], {
            arenaId: isArenaId(match.arenaId) ? match.arenaId : 'moonlit_plains',
            options,
            loadouts: picks,
          });
          const now = this.now();
          await tx
            .update(matches)
            .set({
              status: 'active',
              startedAt: now,
              currentRound: 1,
              stateVersion: 1,
              stateJson: state,
            })
            .where(and(eq(matches.id, match.id), eq(matches.stateVersion, match.stateVersion)));
          await tx.insert(matchRounds).values({
            matchId: match.id,
            roundNumber: 1,
            phase: 'planning',
            rngSeed: randomBytes(16).toString('hex'),
            stateBefore: state,
            deadlineAt: this.deadlineFor(options),
          });
          return true;
        }
        return false;
      });
      return this.afterChange(actor, p.matchId, { broadcast: true, started, lobby: started });
    });
  }

  // --------------------------------------------------------------- round

  submitAction(actor: Actor, p: ActionSubmitPayload): Promise<Done<ActionAck>> {
    return this.locks.run(matchKey(p.matchId), async () => {
      const result = await this.db.transaction(async (tx) => {
        const match = await lockMatch(tx, p.matchId);
        if (!match) throw new ServiceError('not_found', 'Match not found');
        const players = await getPlayers(tx, p.matchId);
        const me = players.find((x) => x.userId === actor.id);
        const opponent = players.find((x) => x.userId !== actor.id);
        if (!me) throw new ServiceError('not_in_match', 'You are not in this match');
        if (match.status !== 'active') throw new ServiceError('wrong_phase', 'Match is not active');
        if (p.round !== match.currentRound) {
          throw new ServiceError('stale_round', 'That round is no longer current');
        }
        const round = await lockRound(tx, p.matchId, match.currentRound);
        if (round?.phase !== 'planning') throw new Error('Current round row missing or resolved');
        const slot = toSlot(me.slot);
        const lockedAt = slot === 1 ? round.p1LockedAt : round.p2LockedAt;
        if (lockedAt !== null) {
          const prevAction = parseSubmittedAction(slot === 1 ? round.p1Action : round.p2Action);
          const prevSub = slot === 1 ? round.p1SubmissionId : round.p2SubmissionId;
          if (
            prevSub === p.submissionId &&
            prevAction?.actionId === p.actionId &&
            (prevAction.prediction ?? null) === (p.prediction ?? null)
          ) {
            return { kind: 'duplicate' as const };
          }
          throw new ServiceError('already_locked', 'You already locked an action this round');
        }
        if (round.deadlineAt !== null && this.now() >= round.deadlineAt) {
          // The sweep (or the next snapshot) auto-locks the missing players and resolves.
          throw new ServiceError('wrong_phase', 'Time is up for this round', 'time_up');
        }
        const state = parseMatchState(match.stateJson);
        const prediction = p.prediction ?? null;
        const validation = validateAction(state, idx(slot), {
          actionId: p.actionId,
          prediction,
        });
        if (!validation.ok) {
          throw new ServiceError('action_rejected', 'Action not allowed', validation.reason);
        }
        const now = this.now();
        const lock =
          slot === 1
            ? {
                p1Action: { actionId: p.actionId, prediction },
                p1LockedAt: now,
                p1SubmissionId: p.submissionId,
              }
            : {
                p2Action: { actionId: p.actionId, prediction },
                p2LockedAt: now,
                p2SubmissionId: p.submissionId,
              };
        await tx
          .update(matchRounds)
          .set(lock)
          .where(
            and(eq(matchRounds.matchId, p.matchId), eq(matchRounds.roundNumber, round.roundNumber)),
          );
        const merged: RoundRow = { ...round, ...lock };
        const bothLocked = merged.p1LockedAt !== null && merged.p2LockedAt !== null;
        if (!bothLocked) {
          return { kind: 'locked' as const, opponentId: opponent?.userId ?? null };
        }
        await this.resolveInTx(tx, match, merged, players);
        return { kind: 'resolved' as const, round: round.roundNumber };
      });

      const out: Outbound[] = [];
      const bundle = await this.mustLoad(p.matchId);
      if (result.kind === 'duplicate') {
        return {
          data: { duplicate: true, view: buildMatchView(bundle, actor.id, this.ctx) },
          effects: { out },
        };
      }
      if (result.kind === 'locked') {
        if (result.opponentId) {
          out.push(
            outbound.opponentLocked(result.opponentId, { matchId: p.matchId, round: p.round }),
          );
        }
        return {
          data: { duplicate: false, view: buildMatchView(bundle, actor.id, this.ctx) },
          effects: { out },
        };
      }
      const effects = await this.resolvedEffects(bundle, result.round);
      return {
        data: { duplicate: false, view: buildMatchView(bundle, actor.id, this.ctx) },
        effects,
      };
    });
  }

  /** Resolves the locked round exactly once inside the caller's transaction. */
  private async resolveInTx(
    tx: Executor,
    match: MatchRow,
    round: RoundRow,
    players: readonly MatchPlayerRow[],
  ): Promise<void> {
    const a1 = parseStoredAction(round.p1Action);
    const a2 = parseStoredAction(round.p2Action);
    if (!a1 || !a2) throw new Error('Both actions must be locked');
    const state = parseMatchState(match.stateJson);
    // One recording source for the whole step so the round-event draws are persisted too.
    const random = createRecordingRandom(createSeededRandom(round.rngSeed));
    const resolution = resolveRound(state, [a1, a2], random);
    const events: CombatEvent[] = [...resolution.events];
    const finished = resolution.state.phase === 'finished';
    let nextState: MatchState = resolution.state;
    let nextRoundNumber = match.currentRound;
    if (!finished) {
      const next = startNextRound(resolution.state, random);
      events.push(...next.events);
      nextState = next.state;
      nextRoundNumber = match.currentRound + 1;
    }
    await tx.insert(matchEvents).values(
      events.map((e, i) => ({
        matchId: match.id,
        roundNumber: round.roundNumber,
        sequenceNumber: i,
        eventType: e.type,
        payloadJson: e,
      })),
    );
    await tx
      .update(matchRounds)
      .set({
        phase: 'resolved',
        rngDraws: [...random.draws],
        stateAfter: resolution.state,
        resolvedAt: new Date(),
      })
      .where(
        and(eq(matchRounds.matchId, match.id), eq(matchRounds.roundNumber, round.roundNumber)),
      );

    const base = {
      stateJson: nextState,
      stateVersion: match.stateVersion + 1,
      currentRound: nextRoundNumber,
    };
    if (finished) {
      const outcome = resolution.state.outcome;
      const winnerSlot = outcome?.kind === 'win' ? (outcome.winner === 0 ? 1 : 2) : null;
      const winner = players.find((x) => x.slot === winnerSlot);
      await this.updateMatchGuarded(tx, match, {
        ...base,
        status: 'completed',
        completedAt: new Date(),
        winnerId: winner?.userId ?? null,
        isDraw: winnerSlot === null,
        endReason: winnerSlot === null ? 'draw' : 'knockout',
      });
      await this.writeFinalStats(tx, match.id, players, nextState);
    } else {
      await this.updateMatchGuarded(tx, match, base);
      await tx.insert(matchRounds).values({
        matchId: match.id,
        roundNumber: nextRoundNumber,
        phase: 'planning',
        rngSeed: randomBytes(16).toString('hex'),
        stateBefore: nextState,
        deadlineAt: this.deadlineFor(nextState.options),
      });
    }
  }

  // ---------------------------------------------------------- turn timer

  /**
   * Auto-locks `hesitate` for every player who has not locked once the round deadline has passed,
   * then resolves exactly once through the normal path (COMBAT_RULES §16.6). The deadline is read
   * from the database, so this survives a restart. Returns the effects to publish, one per round
   * resolved (empty when nothing is overdue). `only` limits the check to one match.
   */
  async expireOverdue(only?: string): Promise<Effects[]> {
    const now = this.now();
    const due = await this.db
      .select({ matchId: matchRounds.matchId, round: matchRounds.roundNumber })
      .from(matchRounds)
      .innerJoin(matches, eq(matches.id, matchRounds.matchId))
      .where(
        and(
          eq(matchRounds.phase, 'planning'),
          eq(matches.status, 'active'),
          eq(matches.currentRound, matchRounds.roundNumber),
          lte(matchRounds.deadlineAt, now),
          ...(only !== undefined ? [eq(matchRounds.matchId, only)] : []),
        ),
      )
      .orderBy(asc(matchRounds.deadlineAt));
    const out: Effects[] = [];
    for (const d of due) {
      const effects = await this.expireRound(d.matchId, d.round);
      if (effects) out.push(effects);
    }
    return out;
  }

  private expireRound(matchId: string, roundNumber: number): Promise<Effects | null> {
    return this.locks.run(matchKey(matchId), async () => {
      const resolved = await this.db.transaction(async (tx) => {
        const match = await lockMatch(tx, matchId);
        if (match?.status !== 'active' || match.currentRound !== roundNumber) return false;
        const round = await lockRound(tx, matchId, roundNumber);
        if (round?.phase !== 'planning' || round.deadlineAt === null) return false;
        const at = this.now();
        if (at < round.deadlineAt) return false;
        const hesitate: RoundSubmission = { actionId: 'hesitate', prediction: null };
        const lock = {
          ...(round.p1LockedAt === null && { p1Action: hesitate, p1LockedAt: at }),
          ...(round.p2LockedAt === null && { p2Action: hesitate, p2LockedAt: at }),
        };
        await tx
          .update(matchRounds)
          .set(lock)
          .where(and(eq(matchRounds.matchId, matchId), eq(matchRounds.roundNumber, roundNumber)));
        const players = await getPlayers(tx, matchId);
        await this.resolveInTx(tx, match, { ...round, ...lock }, players);
        return true;
      });
      if (!resolved) return null;
      return this.resolvedEffects(await this.mustLoad(matchId), roundNumber);
    });
  }

  private async updateMatchGuarded(
    tx: Executor,
    match: MatchRow,
    set: Partial<typeof matches.$inferInsert>,
  ): Promise<void> {
    const rows = await tx
      .update(matches)
      .set(set)
      .where(and(eq(matches.id, match.id), eq(matches.stateVersion, match.stateVersion)))
      .returning({ id: matches.id });
    if (rows.length !== 1) throw new Error('state_version conflict');
  }

  private async writeFinalStats(
    tx: Executor,
    matchId: string,
    players: readonly MatchPlayerRow[],
    state: MatchState,
  ): Promise<void> {
    for (const row of players) {
      const ps = state.players[row.slot === 1 ? 0 : 1];
      await tx
        .update(matchPlayers)
        .set({
          finalHealth: ps.health,
          damageDealt: ps.stats.damageDealt,
          damageReceived: ps.stats.damageReceived,
          actionCounts: ps.stats.actionCounts,
        })
        .where(and(eq(matchPlayers.matchId, matchId), eq(matchPlayers.userId, row.userId)));
    }
  }

  private async resolvedEffects(bundle: MatchBundle, round: number): Promise<Effects> {
    const out: Outbound[] = [];
    const resolved = bundle.lastResolved;
    if (resolved?.round !== round) throw new Error('Resolved round not found');
    const resolution = toResolutionView(resolved.round, resolved.events);
    const userIds = bundle.players.map((p) => p.userId);
    for (const uid of userIds) {
      out.push(
        outbound.roundResolved(uid, {
          matchId: bundle.match.id,
          resolution,
          view: buildMatchView(bundle, uid, this.ctx),
        }),
      );
    }
    for (const line of resolution.dialogue) {
      for (const uid of userIds) {
        out.push(outbound.dialogue(uid, { matchId: bundle.match.id, round, line }));
      }
    }
    if (bundle.match.status === 'completed') {
      await this.pushFinished(out, bundle);
      return { out, leave: { matchId: bundle.match.id } };
    }
    for (const uid of userIds) {
      out.push(
        outbound.roundStarted(uid, { matchId: bundle.match.id, round: bundle.match.currentRound }),
      );
    }
    return { out };
  }

  private async pushFinished(out: Outbound[], bundle: MatchBundle): Promise<void> {
    const summary = buildMatchSummary(bundle.match, bundle.players, bundle.users);
    const leaderboard = await this.leaderboard();
    for (const p of bundle.players) {
      out.push(
        outbound.matchFinished(p.userId, { matchId: bundle.match.id, summary, leaderboard }),
      );
    }
    out.push(outbound.lobbyState(await this.lobbyState()));
  }

  // --------------------------------------------------------------- taunts

  sendTaunt(actor: Actor, p: TauntSendPayload): Promise<Done<undefined>> {
    return this.locks.run(matchKey(p.matchId), async () => {
      const broadcast = await this.db.transaction(async (tx): Promise<TauntBroadcast> => {
        const match = await lockMatch(tx, p.matchId);
        if (!match) throw new ServiceError('not_found', 'Match not found');
        const players = await getPlayers(tx, p.matchId);
        const me = players.find((x) => x.userId === actor.id);
        if (!me) throw new ServiceError('not_in_match', 'You are not in this match');
        if (match.status !== 'active') throw new ServiceError('wrong_phase', 'Match is not active');
        if (p.round !== match.currentRound) {
          throw new ServiceError('stale_round', 'That round is no longer current');
        }
        const slot = toSlot(me.slot);
        let text: string;
        let phraseId: string | null = null;
        let animationId: string | null = null;
        let audioAssetId: string | null = null;
        if (p.taunt.kind === 'phrase') {
          const phrase = PHRASE_BY_ID.get(p.taunt.phraseId);
          if (!phrase?.manual || !phrase.enabled || !MANUAL_PHRASE_IDS.includes(phrase.id)) {
            throw new ServiceError('unknown_taunt', 'Unknown taunt');
          }
          text = phrase.text;
          phraseId = phrase.id;
          animationId = phrase.animationId;
          audioAssetId = phrase.audioAssetId;
        } else {
          const [row] = await tx
            .select({ text: playerTaunts.text, enabled: playerTaunts.enabled })
            .from(playerTaunts)
            .where(and(eq(playerTaunts.id, p.taunt.tauntId), eq(playerTaunts.userId, actor.id)));
          if (!row?.enabled) throw new ServiceError('unknown_taunt', 'Unknown taunt');
          text = row.text;
        }
        const flag = slot === 1 ? matchRounds.p1Taunted : matchRounds.p2Taunted;
        const flipped = await tx
          .update(matchRounds)
          .set(slot === 1 ? { p1Taunted: true } : { p2Taunted: true })
          .where(
            and(
              eq(matchRounds.matchId, p.matchId),
              eq(matchRounds.roundNumber, p.round),
              eq(matchRounds.phase, 'planning'),
              eq(flag, false),
            ),
          )
          .returning({ round: matchRounds.roundNumber });
        if (flipped.length !== 1) {
          throw new ServiceError('taunt_limit', 'One taunt per round');
        }
        return {
          matchId: p.matchId,
          round: p.round,
          fromSlot: slot,
          text,
          phraseId,
          animationId,
          audioAssetId,
        };
      });
      return {
        data: undefined,
        effects: { out: [outbound.taunt(p.matchId, broadcast)] },
      };
    });
  }

  // ---------------------------------------------------------- pet the cat

  /**
   * Cosmetic "Pet Savita Billi": relays a tiny event to both players of an active match. It reads
   * nothing but membership, writes nothing and never touches combat state. One pet per 350 ms.
   */
  async petCat(actor: Actor, p: CatPetPayload): Promise<Done<undefined>> {
    const nowMs = Date.now();
    const last = this.lastPet.get(actor.id);
    if (last !== undefined && nowMs - last < CAT_PET_MIN_GAP_MS) {
      throw new ServiceError('rate_limited', 'Easy, Savita Billi needs a breather');
    }
    this.lastPet.set(actor.id, nowMs);
    const [match] = await this.db
      .select({ status: matches.status })
      .from(matches)
      .where(eq(matches.id, p.matchId));
    if (!match) throw new ServiceError('not_found', 'Match not found');
    const players = await getPlayers(this.db, p.matchId);
    const me = players.find((x) => x.userId === actor.id);
    if (!me) throw new ServiceError('not_in_match', 'You are not in this match');
    if (match.status !== 'active') throw new ServiceError('wrong_phase', 'Match is not active');
    return {
      data: undefined,
      effects: {
        out: [outbound.catPetted(p.matchId, { matchId: p.matchId, fromSlot: toSlot(me.slot) })],
      },
    };
  }

  // ------------------------------------------------------- forfeit/rematch

  forfeit(actor: Actor, matchId: string): Promise<Done<MatchView>> {
    return this.locks.run(matchKey(matchId), async () => {
      await this.db.transaction(async (tx) => {
        const match = await lockMatch(tx, matchId);
        if (!match) throw new ServiceError('not_found', 'Match not found');
        const players = await getPlayers(tx, matchId);
        if (!players.some((x) => x.userId === actor.id)) {
          throw new ServiceError('not_in_match', 'You are not in this match');
        }
        if (match.status !== 'active') throw new ServiceError('wrong_phase', 'Match is not active');
        const opponent = players.find((x) => x.userId !== actor.id);
        if (!opponent) throw new Error('Active match without opponent');
        await this.updateMatchGuarded(tx, match, {
          status: 'completed',
          completedAt: new Date(),
          winnerId: opponent.userId,
          isDraw: false,
          endReason: 'forfeit',
          stateVersion: match.stateVersion + 1,
        });
        await this.writeFinalStats(tx, matchId, players, parseMatchState(match.stateJson));
      });
      const bundle = await this.mustLoad(matchId);
      const out: Outbound[] = [];
      for (const p of bundle.players) {
        out.push(outbound.matchState(p.userId, buildMatchView(bundle, p.userId, this.ctx)));
      }
      await this.pushFinished(out, bundle);
      return {
        data: buildMatchView(bundle, actor.id, this.ctx),
        effects: { out, leave: { matchId } },
      };
    });
  }

  rematchRequest(actor: Actor, matchId: string): Promise<Done<MatchView>> {
    return this.locks.run(LOBBY_KEY, async () => {
      const outcome = await this.db.transaction(
        async (tx): Promise<{ created: string | null; child: string | null }> => {
          const match = await lockMatch(tx, matchId);
          if (!match) throw new ServiceError('not_found', 'Match not found');
          const players = await getPlayers(tx, matchId);
          if (!players.some((x) => x.userId === actor.id)) {
            throw new ServiceError('not_in_match', 'You are not in this match');
          }
          if (match.status !== 'completed') {
            throw new ServiceError('wrong_phase', 'Only a finished match can be rematched');
          }
          await tx
            .update(matchPlayers)
            .set({ rematchRequested: true })
            .where(and(eq(matchPlayers.matchId, matchId), eq(matchPlayers.userId, actor.id)));
          const flags = players.map((x) => (x.userId === actor.id ? true : x.rematchRequested));
          const [existing] = await tx
            .select({ id: matches.id, status: matches.status })
            .from(matches)
            .where(eq(matches.rematchOf, matchId))
            .limit(1);
          if (existing) {
            if (existing.status === 'setup' || existing.status === 'active') {
              return { created: null, child: existing.id };
            }
            // Throwing rolls back the flag update above.
            throw new ServiceError('wrong_phase', 'This rematch is no longer available');
          }
          if (players.length < 2 || !flags.every(Boolean)) return { created: null, child: null };
          if (await findOpenMatch(tx)) {
            throw new ServiceError('match_already_open', 'Another match is already open');
          }
          const [created] = await tx
            .insert(matches)
            .values({
              status: 'setup',
              playerOneId: match.playerOneId,
              playerTwoId: match.playerTwoId,
              rulesVersion: RULES_VERSION,
              arenaId: pickArena(),
              optionsJson: parseMatchOptions(match.optionsJson),
              rematchOf: matchId,
            })
            .returning({ id: matches.id });
          if (!created) throw new Error('rematch insert failed');
          await tx.insert(matchPlayers).values(
            players.map((x) => ({
              matchId: created.id,
              userId: x.userId,
              slot: x.slot,
              characterId: x.characterId,
            })),
          );
          return { created: created.id, child: created.id };
        },
      );
      const targetId = outcome.child ?? matchId;
      return this.afterChange(actor, targetId, {
        // Re-broadcast the old match only while no rematch exists yet.
        broadcast: outcome.child === null || outcome.created !== null,
        join: outcome.created !== null,
        lobby: outcome.created !== null,
      });
    });
  }

  // -------------------------------------------------------------- helpers

  private async lockSetup(
    tx: Executor,
    actor: Actor,
    matchId: string,
  ): Promise<{ match: MatchRow; me: MatchPlayerRow }> {
    const match = await lockMatch(tx, matchId);
    if (!match) throw new ServiceError('not_found', 'Match not found');
    const players = await getPlayers(tx, matchId);
    const me = players.find((x) => x.userId === actor.id);
    if (!me) throw new ServiceError('not_in_match', 'You are not in this match');
    if (match.status !== 'setup') throw new ServiceError('wrong_phase', 'Match is not in setup');
    return { match, me };
  }

  private async mustLoad(matchId: string): Promise<MatchBundle> {
    const bundle = await loadBundle(this.db, matchId);
    if (!bundle) throw new Error('Match vanished');
    return bundle;
  }

  /** Builds the ack view and the post-commit broadcasts for state-changing setup flows. */
  private async afterChange(
    actor: Actor,
    matchId: string,
    opts: {
      join?: boolean;
      lobby?: boolean;
      broadcast?: boolean;
      started?: boolean;
      leave?: boolean;
    },
  ): Promise<Done<MatchView>> {
    const bundle = await this.mustLoad(matchId);
    const out: Outbound[] = [];
    const userIds = bundle.players.map((p) => p.userId);
    if (opts.started) {
      for (const uid of userIds) {
        out.push(outbound.matchStarted(uid, buildMatchView(bundle, uid, this.ctx)));
      }
    }
    if (opts.broadcast) {
      for (const uid of userIds) {
        out.push(outbound.matchState(uid, buildMatchView(bundle, uid, this.ctx)));
      }
    }
    if (opts.lobby) out.push(outbound.lobbyState(await this.lobbyState()));
    const effects: Effects = {
      out,
      ...(opts.join && { join: { matchId, userIds } }),
      ...(opts.leave && { leave: { matchId } }),
    };
    return { data: buildMatchView(bundle, actor.id, this.ctx), effects };
  }
}

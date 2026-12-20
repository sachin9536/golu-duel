/**
 * Player-safe view builders. The ONLY data taken from `round` for a viewer is their own locked
 * action and taunt flag plus both players' boolean `locked` flags. RNG seeds, the opponent's
 * pending action and raw state internals are never copied.
 */
import {
  MODES,
  type MatchOutcome,
  type MatchState,
  getActionAvailability,
  totalShield,
  type ArenaId,
  type PlayerState,
} from '@golu/combat-engine';
import {
  computeAwards,
  selectAutoDialogue,
  type Award,
  type PlayerMatchStats,
  type CombatantView,
  type LobbyMatchSummary,
  type LobbyPlayer,
  type LobbyState,
  type MatchDetail,
  type MatchOutcomeView,
  type MatchPlayerView,
  type MatchSummary,
  type MatchSummaryPlayer,
  type MatchView,
  DEFAULT_CAT_SKIN,
  type PublicUser,
  type RoundResolutionView,
  type Slot,
} from '@golu/shared';
import {
  draftPicksOf,
  parseActionCounts,
  parseLoadout,
  parseMatchOptions,
  parseMatchState,
  parseSubmittedAction,
  isArenaId,
  isCharacterId,
} from './guards.js';
import { toSlot, type MatchBundle, type MatchPlayerRow, type UserInfo } from './repo.js';

export interface ViewContext {
  isOnline: (userId: string) => boolean;
}

function combatantView(p: PlayerState): CombatantView {
  return {
    characterId: p.characterId,
    health: p.health,
    mana: p.mana,
    ultimateCharge: p.ultimateCharge,
    shield: totalShield(p),
    shields: p.shields,
    statuses: p.statuses,
    cooldowns: p.cooldowns,
    billiGuard: p.billiGuard,
    billiCompanion: p.billiCompanion,
    overdrive: p.overdrive,
    passive: p.passive,
    predictionReadyOnRound: p.predictionReadyOnRound,
  };
}

export function toPublicUser(u: UserInfo): PublicUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    slot: u.slot,
    avatarId: u.avatarId,
  };
}

export function toResolutionView(
  round: number,
  events: RoundResolutionView['events'],
): RoundResolutionView {
  return { round, events, dialogue: selectAutoDialogue(events) };
}

export function slotOf(bundle: MatchBundle, userId: string): Slot | null {
  const row = bundle.players.find((p) => p.userId === userId);
  return row ? toSlot(row.slot) : null;
}

function outcomeOf(bundle: MatchBundle): MatchOutcomeView | null {
  const { match } = bundle;
  if (match.status === 'abandoned') return { kind: 'cancelled' };
  if (match.status !== 'completed') return null;
  if (match.isDraw) return { kind: 'draw' };
  const winner = bundle.players.find((p) => p.userId === match.winnerId);
  if (!winner) return null;
  return {
    kind: 'win',
    winnerSlot: toSlot(winner.slot),
    reason: match.endReason === 'forfeit' ? 'forfeit' : 'knockout',
  };
}

function toMatchStats(p: PlayerState): PlayerMatchStats {
  const st = p.stats;
  return {
    damageDealt: st.damageDealt,
    damageReceived: st.damageReceived,
    damageBlocked: st.damageBlocked,
    damageReflected: st.damageReflected,
    manaStolen: st.manaStolen,
    correctGuesses: st.correctGuesses,
    billiSummons: st.billiSummons,
    billiHealing: st.billiHealing,
    defenceActionsPlayed: st.defenceActionsPlayed,
    minHealthReached: st.minHealthReached,
    overdriveRounds: st.overdriveRounds,
  };
}

/** Final stats and awards of a completed match, from its persisted final state (no extra column needed). */
function resultOf(
  match: MatchBundle['match'],
  players: readonly MatchPlayerRow[],
): { stats: [PlayerMatchStats, PlayerMatchStats]; awards: Award[] } | null {
  if (match.status !== 'completed' || match.stateJson === null) return null;
  let state: MatchState;
  try {
    state = parseMatchState(match.stateJson);
  } catch {
    return null;
  }
  const stats: [PlayerMatchStats, PlayerMatchStats] = [
    toMatchStats(state.players[0]),
    toMatchStats(state.players[1]),
  ];
  const winner = players.find((p) => p.userId === match.winnerId);
  const outcome: MatchOutcome | null = match.isDraw
    ? { kind: 'draw' }
    : winner
      ? { kind: 'win', winner: winner.slot === 1 ? 0 : 1 }
      : null;
  return { stats, awards: computeAwards(stats, outcome) };
}

export function buildMatchView(bundle: MatchBundle, viewerId: string, ctx: ViewContext): MatchView {
  const { match, round } = bundle;
  const yourSlot = slotOf(bundle, viewerId);
  if (yourSlot === null) throw new Error('Viewer is not a participant');
  const state = match.stateJson === null ? null : parseMatchState(match.stateJson);
  const planning = match.status === 'active' && round?.phase === 'planning';
  const result = resultOf(match, bundle.players);

  const playerView = (slot: Slot): MatchPlayerView | null => {
    const row: MatchPlayerRow | undefined = bundle.players.find((p) => p.slot === slot);
    if (!row) {
      if (slot === 2) return null;
      const user: UserInfo | undefined = bundle.users.find((u) => u.slot === slot);
      return {
        slot,
        userId: user?.id ?? '',
        displayName: user?.displayName ?? '',
        avatarId: user?.avatarId ?? 'default',
        characterId: null,
        ready: false,
        online: false,
        locked: false,
        rematchRequested: false,
        catSkin: user?.catSkin ?? DEFAULT_CAT_SKIN,
        combat: null,
        loadout: null,
        joined: false,
      };
    }
    const user = bundle.users.find((u) => u.id === row.userId);
    const lockedAt = slot === 1 ? round?.p1LockedAt : round?.p2LockedAt;
    const combatState = state?.players[slot === 1 ? 0 : 1];
    // Loadouts are private to their owner during setup and public once the match is active.
    let loadout: MatchPlayerView['loadout'] = null;
    if (combatState) loadout = draftPicksOf(combatState.loadout);
    else if (slot === yourSlot) loadout = parseLoadout(row.loadoutJson);
    return {
      slot,
      userId: row.userId,
      displayName: user?.displayName ?? '',
      avatarId: user?.avatarId ?? 'default',
      characterId: isCharacterId(row.characterId) ? row.characterId : null,
      ready: row.isReady,
      online: ctx.isOnline(row.userId),
      locked: planning && lockedAt != null,
      rematchRequested: row.rematchRequested,
      catSkin: user?.catSkin ?? DEFAULT_CAT_SKIN,
      combat: combatState ? combatantView(combatState) : null,
      loadout,
      joined: true,
    };
  };
  const first = playerView(1);
  if (first === null) throw new Error('unreachable');
  const second = playerView(2);

  const ownAction = yourSlot === 1 ? round?.p1Action : round?.p2Action;
  const yourLockedAction = planning ? (parseSubmittedAction(ownAction)?.actionId ?? null) : null;
  const yourLockedPrediction = planning
    ? (parseSubmittedAction(ownAction)?.prediction ?? null)
    : null;
  const yourTaunted = yourSlot === 1 ? round?.p1Taunted : round?.p2Taunted;

  const options = state?.options ?? parseMatchOptions(match.optionsJson);
  const yourPlayer = state?.players[yourSlot === 1 ? 0 : 1];
  const hand = yourPlayer?.loadout ?? [];
  const deadline = planning ? (round.deadlineAt ?? null) : null;
  const phase: MatchView['phase'] =
    match.status === 'setup' ? 'setup' : match.status === 'active' ? 'planning' : 'finished';

  return {
    matchId: match.id,
    status: toMatchStatus(match.status),
    rulesVersion: match.rulesVersion,
    stateVersion: match.stateVersion,
    round: match.currentRound,
    phase,
    yourSlot,
    options,
    maxHealth: state?.maxHealth ?? MODES[options.mode].maxHealth,
    hazardWarning: planning ? (state?.hazardWarning ?? null) : null,
    suddenDeath: state?.suddenDeath ?? false,
    roundDeadline: deadline?.toISOString() ?? null,
    yourLoadout: (yourSlot === 1 ? first : second)?.loadout ?? null,
    arena: { id: arenaIdOf(match.arenaId, state?.arenaId) },
    roundEvent: planning ? (state?.roundEvent ?? null) : null,
    players: [first, second],
    yourLockedAction,
    yourLockedPrediction,
    availableActions:
      planning && state?.phase === 'planning'
        ? getActionAvailability(state, yourSlot === 1 ? 0 : 1).filter((a) =>
            hand.includes(a.actionId),
          )
        : [],
    yourTauntUsed: planning && yourTaunted === true,
    lastResolution: bundle.lastResolved
      ? toResolutionView(bundle.lastResolved.round, bundle.lastResolved.events)
      : null,
    outcome: outcomeOf(bundle),
    awards: result?.awards ?? [],
    matchStats: result?.stats ?? null,
    rematchOf: match.rematchOf,
    createdAt: match.createdAt.toISOString(),
    startedAt: match.startedAt?.toISOString() ?? null,
    completedAt: match.completedAt?.toISOString() ?? null,
  };
}

/** The column wins; a pre-2.0.0 match falls back to the (normalised) state, then to neutral. */
function arenaIdOf(column: string | null, fromState?: ArenaId): ArenaId {
  if (isArenaId(column)) return column;
  return fromState ?? 'moonlit_plains';
}

function toMatchStatus(s: string): MatchView['status'] {
  if (s === 'setup' || s === 'active' || s === 'completed' || s === 'abandoned') return s;
  throw new Error('Invalid match status');
}

function toEndReason(s: string | null): MatchSummary['endReason'] {
  if (s === null) return null;
  if (s === 'knockout' || s === 'draw' || s === 'forfeit' || s === 'cancelled') return s;
  throw new Error('Invalid end reason');
}

export function buildMatchSummary(
  match: MatchBundle['match'],
  players: readonly MatchPlayerRow[],
  allUsers: readonly UserInfo[],
): MatchSummary {
  const winner = players.find((p) => p.userId === match.winnerId);
  const result = resultOf(match, players);
  const summaryPlayers: MatchSummaryPlayer[] = players.map((p) => ({
    slot: toSlot(p.slot),
    userId: p.userId,
    displayName: allUsers.find((u) => u.id === p.userId)?.displayName ?? '',
    characterId: isCharacterId(p.characterId) ? p.characterId : null,
    finalHealth: p.finalHealth,
    damageDealt: p.damageDealt,
    damageReceived: p.damageReceived,
    actionCounts: parseActionCounts(p.actionCounts),
    stats: result?.stats[p.slot === 1 ? 0 : 1] ?? null,
  }));
  return {
    matchId: match.id,
    status: toMatchStatus(match.status),
    endReason: toEndReason(match.endReason),
    winnerSlot: winner ? toSlot(winner.slot) : null,
    isDraw: match.isDraw,
    // A forfeit happens while the current round is still planning (resolution is atomic), so only
    // the previous rounds were resolved.
    rounds:
      match.endReason === 'forfeit' ? Math.max(0, match.currentRound - 1) : match.currentRound,
    durationSeconds:
      match.startedAt && match.completedAt
        ? Math.round((match.completedAt.getTime() - match.startedAt.getTime()) / 1000)
        : null,
    startedAt: match.startedAt?.toISOString() ?? null,
    completedAt: match.completedAt?.toISOString() ?? null,
    players: summaryPlayers,
    arenaId: isArenaId(match.arenaId) ? match.arenaId : null,
    awards: result?.awards ?? [],
  };
}

export function buildMatchDetail(
  bundle: Pick<MatchBundle, 'match' | 'players' | 'users'>,
  roundLog: ReadonlyArray<{ round: number; events: RoundResolutionView['events'] }>,
): MatchDetail {
  return {
    ...buildMatchSummary(bundle.match, bundle.players, bundle.users),
    roundLog: roundLog.map((r) => toResolutionView(r.round, r.events)),
  };
}

export function buildLobbyState(
  allUsers: readonly UserInfo[],
  open: {
    match: MatchBundle['match'];
    players: readonly MatchPlayerRow[];
  } | null,
  lastFinishedMatchId: string | null,
  ctx: ViewContext,
): LobbyState {
  const players: LobbyPlayer[] = allUsers.map((u) => ({
    ...toPublicUser(u),
    online: ctx.isOnline(u.id),
  }));
  let openMatch: LobbyMatchSummary | null = null;
  if (open && (open.match.status === 'setup' || open.match.status === 'active')) {
    const creator = open.players.find((p) => p.userId === open.match.playerOneId);
    openMatch = {
      matchId: open.match.id,
      status: open.match.status,
      createdBySlot: toSlot(creator?.slot ?? open.players[0]?.slot ?? 1),
      arenaId: isArenaId(open.match.arenaId) ? open.match.arenaId : null,
      joinedSlots: open.players.map((p) => toSlot(p.slot)),
      round: open.match.currentRound,
      options: parseMatchOptions(open.match.optionsJson),
    };
  }
  return { players, openMatch, lastFinishedMatchId };
}

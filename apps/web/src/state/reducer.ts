/**
 * Pure app state machine. The server is authoritative: views from the socket replace local
 * state wholesale (older `stateVersion`s are ignored), and nothing here computes combat.
 */
import type {
  DialogueLine,
  LeaderboardView,
  LobbySnapshot,
  LobbyState,
  MatchOutcomeView,
  MatchSummary,
  MatchView,
  RoundResolutionView,
  Slot,
  TauntBroadcast,
} from '@golu/shared';
import type { AuthUser, Profile } from '../net/api';
import { DEFAULT_SETTINGS, type UiSettings } from './settings';
import { battlePhaseOf, type BattlePhase } from './battlePhase';
import { bannersFromEvents, MAX_BANNERS, type Banner } from './banners';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';
export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';
export type NavScreen = 'main' | 'history' | 'leaderboard' | 'settings';
export type Screen =
  'loading' | 'login' | 'lobby' | 'select' | 'battle' | 'result' | 'history' | 'settings';

export interface Bubble {
  id: number;
  key: string;
  slot: Slot;
  text: string;
  kind: 'dialogue' | 'taunt';
  round: number;
}

export interface ResultInfo {
  matchId: string;
  summary: MatchSummary;
  leaderboard: LeaderboardView;
}

export interface LatestResolution {
  seq: number;
  matchId: string;
  resolution: RoundResolutionView;
}

/** A cosmetic "pet Savita Billi" seen on the wire (both players' pets are echoed). */
export interface CatPetSignal {
  seq: number;
  matchId: string;
  fromSlot: Slot;
}

export interface Notice {
  id: number;
  kind: 'error' | 'info';
  text: string;
}

export interface AppState {
  auth: AuthStatus;
  user: AuthUser | null;
  profile: Pick<Profile, 'displayName' | 'avatarId'> | null;
  settings: UiSettings;
  connection: ConnectionStatus;
  lobby: LobbyState | null;
  match: MatchView | null;
  nav: NavScreen;
  result: ResultInfo | null;
  dismissedResults: string[];
  /** Resolutions of the current match, ordered by round (for the combat log). */
  log: RoundResolutionView[];
  latestResolution: LatestResolution | null;
  /** True while the arena plays the latest resolution (gates the jump to the Result screen). */
  animating: boolean;
  bubbles: Bubble[];
  bubbleSeq: number;
  /** Banner queue (head is on screen). */
  banners: Banner[];
  bannerSeq: number;
  notice: Notice | null;
  noticeSeq: number;
  catPet: CatPetSignal | null;
}

export const MAX_BUBBLES = 6;

export function createInitialState(settings: UiSettings = DEFAULT_SETTINGS): AppState {
  return {
    auth: 'loading',
    user: null,
    profile: null,
    settings,
    connection: 'connecting',
    lobby: null,
    match: null,
    nav: 'main',
    result: null,
    dismissedResults: [],
    log: [],
    latestResolution: null,
    animating: false,
    bubbles: [],
    bubbleSeq: 0,
    banners: [],
    bannerSeq: 0,
    notice: null,
    noticeSeq: 0,
    catPet: null,
  };
}

export type AppAction =
  | { type: 'auth/authenticated'; user: AuthUser }
  | { type: 'auth/anonymous' }
  | { type: 'auth/logout' }
  | { type: 'profile/set'; profile: Pick<Profile, 'displayName' | 'avatarId'> }
  | { type: 'settings/set'; settings: UiSettings }
  | { type: 'connection/changed'; status: ConnectionStatus }
  | { type: 'snapshot'; snapshot: LobbySnapshot }
  | { type: 'lobby/state'; lobby: LobbyState }
  | { type: 'match/state'; view: MatchView }
  | { type: 'round/started'; matchId: string; round: number }
  | { type: 'round/resolved'; matchId: string; resolution: RoundResolutionView; view: MatchView }
  | { type: 'opponent/locked'; matchId: string; round: number }
  | { type: 'dialogue/line'; matchId: string; round: number; line: DialogueLine }
  | { type: 'taunt/received'; taunt: TauntBroadcast }
  | { type: 'cat/petted'; matchId: string; fromSlot: Slot }
  | { type: 'match/finished'; matchId: string; summary: MatchSummary; leaderboard: LeaderboardView }
  | { type: 'presence'; userId: string; online: boolean }
  | { type: 'nav/set'; nav: NavScreen }
  | { type: 'result/dismiss'; matchId: string }
  /** A match ended while the client was away (missed `match:finished`): show it as completed. */
  | { type: 'match/recovered'; view: MatchView; summary: MatchSummary }
  | { type: 'animation/done' }
  | { type: 'bubble/expire'; id: number }
  | { type: 'banner/push'; banner: Omit<Banner, 'id'> }
  | { type: 'banner/shift'; id: number }
  | { type: 'notice/set'; kind: Notice['kind']; text: string }
  | { type: 'notice/clear' };

function slotOfPlayer(player: 0 | 1): Slot {
  return player === 0 ? 1 : 2;
}

function mergeLog(log: RoundResolutionView[], r: RoundResolutionView): RoundResolutionView[] {
  const idx = log.findIndex((x) => x.round === r.round);
  if (idx >= 0) {
    const next = log.slice();
    next[idx] = r;
    return next;
  }
  return [...log, r].sort((a, b) => a.round - b.round);
}

function addBubble(
  state: AppState,
  b: Omit<Bubble, 'id'>,
): Pick<AppState, 'bubbles' | 'bubbleSeq'> {
  if (state.bubbles.some((x) => x.key === b.key)) {
    return { bubbles: state.bubbles, bubbleSeq: state.bubbleSeq };
  }
  const id = state.bubbleSeq + 1;
  const bubbles = [...state.bubbles, { ...b, id }].slice(-MAX_BUBBLES);
  return { bubbles, bubbleSeq: id };
}

function pushBanners(state: AppState, items: readonly Omit<Banner, 'id'>[]): AppState {
  let banners = state.banners;
  let seq = state.bannerSeq;
  for (const b of items) {
    if (banners.some((x) => x.key === b.key)) continue;
    seq += 1;
    banners = [...banners, { ...b, id: seq }].slice(-MAX_BANNERS);
  }
  return banners === state.banners ? state : { ...state, banners, bannerSeq: seq };
}

function dialogueBubble(matchId: string, round: number, line: DialogueLine): Omit<Bubble, 'id'> {
  const slot = slotOfPlayer(line.player);
  return {
    key: `d:${matchId}:${round}:${slot}:${line.phraseId}`,
    slot,
    text: line.text,
    kind: 'dialogue',
    round,
  };
}

function isStale(current: MatchView | null, incoming: MatchView): boolean {
  return (
    current !== null &&
    current.matchId === incoming.matchId &&
    incoming.stateVersion < current.stateVersion
  );
}

/** Replace the match view wholesale, resetting per-match UI state when the match changes. */
function applyMatch(state: AppState, view: MatchView): AppState {
  const same = state.match?.matchId === view.matchId;
  let log = same ? state.log : [];
  if (view.lastResolution) log = mergeLog(log, view.lastResolution);
  return {
    ...state,
    match: view,
    log,
    result: state.result?.matchId === view.matchId ? state.result : null,
    bubbles: same ? state.bubbles : [],
    banners: same ? state.banners : [],
    latestResolution: same ? state.latestResolution : null,
    animating: same ? state.animating : false,
  };
}

function setPresence(state: AppState, userId: string, online: boolean): AppState {
  const lobby = state.lobby
    ? {
        ...state.lobby,
        players: state.lobby.players.map((p) => (p.id === userId ? { ...p, online } : p)),
      }
    : state.lobby;
  let match = state.match;
  if (match) {
    const [a, b] = match.players;
    match = {
      ...match,
      players: [
        a.userId === userId ? { ...a, online } : a,
        b && b.userId === userId ? { ...b, online } : b,
      ],
    };
  }
  return { ...state, lobby, match };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'auth/authenticated':
      return { ...state, auth: 'authenticated', user: action.user };
    case 'auth/anonymous':
      return { ...createInitialState(state.settings), auth: 'anonymous', connection: 'offline' };
    case 'auth/logout':
      return { ...createInitialState(state.settings), auth: 'anonymous', connection: 'offline' };
    case 'profile/set':
      return { ...state, profile: action.profile };
    case 'settings/set':
      return { ...state, settings: action.settings };
    case 'connection/changed':
      return { ...state, connection: action.status };

    case 'snapshot': {
      const { lobby, match } = action.snapshot;
      // Keep a running animation when the snapshot is the very state being played back; a foreground
      // resync must not cut it short. Any other change (new match, newer version) resets it.
      const sameState =
        match !== null &&
        state.match?.matchId === match.matchId &&
        state.match.stateVersion === match.stateVersion;
      let next: AppState = {
        ...state,
        lobby,
        connection: 'connected',
        animating: sameState ? state.animating : false,
      };
      if (match) {
        if (!isStale(state.match, match)) next = applyMatch(next, match);
      } else if (state.match && state.match.status !== 'completed') {
        next = { ...next, match: null, log: [], bubbles: [], banners: [] };
      }
      return next;
    }
    case 'match/recovered': {
      const { view, summary } = action;
      // Only when nothing else took the screen in the meantime.
      if (state.match !== null || summary.matchId !== view.matchId) return state;
      if (summary.status !== 'completed') return state;
      const outcome: MatchOutcomeView = summary.isDraw
        ? { kind: 'draw' }
        : summary.winnerSlot !== null
          ? {
              kind: 'win',
              winnerSlot: summary.winnerSlot,
              reason: summary.endReason === 'forfeit' ? 'forfeit' : 'knockout',
            }
          : { kind: 'cancelled' };
      const completed: MatchView = {
        ...view,
        status: 'completed',
        phase: 'finished',
        outcome,
        completedAt: summary.completedAt,
        availableActions: [],
      };
      return { ...state, match: completed, animating: false };
    }
    case 'lobby/state':
      return { ...state, lobby: action.lobby };
    case 'match/state':
      return isStale(state.match, action.view) ? state : applyMatch(state, action.view);

    case 'round/started': {
      const m = state.match;
      if (!m || m.matchId !== action.matchId || action.round <= m.round) return state;
      return {
        ...state,
        match: {
          ...m,
          round: action.round,
          yourLockedAction: null,
          yourLockedPrediction: null,
          yourTauntUsed: false,
          players: [
            { ...m.players[0], locked: false },
            m.players[1] ? { ...m.players[1], locked: false } : null,
          ],
        },
      };
    }

    case 'round/resolved': {
      if (isStale(state.match, action.view)) return state;
      let next = applyMatch(state, action.view);
      next = { ...next, log: mergeLog(next.log, action.resolution) };
      const seq = (state.latestResolution?.seq ?? 0) + 1;
      let acc: AppState = next;
      for (const line of action.resolution.dialogue) {
        acc = {
          ...acc,
          ...addBubble(acc, dialogueBubble(action.matchId, action.resolution.round, line)),
        };
      }
      acc = pushBanners(
        acc,
        bannersFromEvents(action.matchId, action.resolution.round, action.resolution.events),
      );
      return {
        ...acc,
        latestResolution: {
          seq,
          matchId: action.matchId,
          resolution: action.resolution,
        },
        animating: true,
      };
    }

    case 'opponent/locked': {
      const m = state.match;
      if (!m || m.matchId !== action.matchId || m.round !== action.round) return state;
      const [a, b] = m.players;
      const lock = <T extends { slot: Slot; locked: boolean }>(p: T): T =>
        p.slot === m.yourSlot ? p : { ...p, locked: true };
      return { ...state, match: { ...m, players: [lock(a), b ? lock(b) : null] } };
    }

    case 'dialogue/line': {
      if (state.match?.matchId !== action.matchId) return state;
      const bubbles = addBubble(state, dialogueBubble(action.matchId, action.round, action.line));
      return { ...state, ...bubbles };
    }

    case 'taunt/received': {
      const t = action.taunt;
      if (state.match?.matchId !== t.matchId) return state;
      const bubbles = addBubble(state, {
        key: `t:${t.matchId}:${t.round}:${t.fromSlot}`,
        slot: t.fromSlot,
        text: t.text,
        kind: 'taunt',
        round: t.round,
      });
      return { ...state, ...bubbles };
    }

    case 'cat/petted':
      if (state.match?.matchId !== action.matchId) return state;
      return {
        ...state,
        catPet: {
          seq: (state.catPet?.seq ?? 0) + 1,
          matchId: action.matchId,
          fromSlot: action.fromSlot,
        },
      };

    case 'match/finished': {
      const result: ResultInfo = {
        matchId: action.matchId,
        summary: action.summary,
        leaderboard: action.leaderboard,
      };
      return { ...state, result };
    }

    case 'presence':
      return setPresence(state, action.userId, action.online);
    case 'nav/set':
      return { ...state, nav: action.nav };
    case 'result/dismiss':
      return {
        ...state,
        nav: 'main',
        dismissedResults: state.dismissedResults.includes(action.matchId)
          ? state.dismissedResults
          : [...state.dismissedResults, action.matchId],
      };
    case 'animation/done':
      return state.animating ? { ...state, animating: false } : state;
    case 'bubble/expire':
      return { ...state, bubbles: state.bubbles.filter((b) => b.id !== action.id) };
    case 'banner/push':
      return pushBanners(state, [action.banner]);
    case 'banner/shift':
      return { ...state, banners: state.banners.filter((b) => b.id !== action.id) };
    case 'notice/set': {
      const id = state.noticeSeq + 1;
      return { ...state, noticeSeq: id, notice: { id, kind: action.kind, text: action.text } };
    }
    case 'notice/clear':
      return { ...state, notice: null };
  }
}

/** Which screen to show. Derived purely from state. */
export function screenOf(state: AppState): Screen {
  if (state.auth === 'loading') return 'loading';
  if (state.auth === 'anonymous') return 'login';
  const m = state.match;
  const finished =
    m !== null &&
    (m.status === 'completed' || m.phase === 'finished' || state.result?.matchId === m.matchId);
  if (m && m.status === 'active' && !finished) return 'battle';
  if (m && finished && m.status !== 'abandoned') {
    // Let the final round's animation finish before the Result screen replaces the arena.
    if (state.animating && m.status !== 'setup') return 'battle';
    if (!state.dismissedResults.includes(m.matchId)) return 'result';
  }
  if (state.nav === 'history' || state.nav === 'leaderboard') return 'history';
  if (state.nav === 'settings') return 'settings';
  if (m && m.status === 'setup') return 'select';
  return 'lobby';
}

export function myPlayer(match: MatchView) {
  return match.players[match.yourSlot - 1] ?? null;
}

export function otherPlayer(match: MatchView) {
  return match.players[match.yourSlot === 1 ? 1 : 0] ?? null;
}

/** Mobile battle phase (choose / locked / watch) for the current match; `choose` without a match. */
export function battlePhase(state: AppState): BattlePhase {
  return state.match ? battlePhaseOf(state.match, state.animating) : 'choose';
}

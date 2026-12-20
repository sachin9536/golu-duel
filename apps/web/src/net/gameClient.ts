/**
 * GameClient: typed wrapper over the socket port. Owns connection state, the reconnect resync,
 * and per-submission idempotency keys. Authoritative views returned in acks are fed to the
 * reducer; the client never fabricates or predicts game state.
 */
import { eventCues } from '../audio/eventCues';
import type {
  ActionAck,
  LobbySnapshot,
  MatchSummary,
  MatchView,
  TauntSendPayload,
} from '@golu/shared';
import type { ActionCategory, ActionId, CharacterId, MatchOptions } from '@golu/combat-engine';
import { newSubmissionId } from '../lib/ids';
import type { AudioManager } from '../audio/audioManager';
import { planResolution } from '../game/choreography';
import type { AppAction, ConnectionStatus } from '../state/reducer';
import { NETWORK_FAILURE, friendlyError, type ClientErrorCode, type Reply } from './errors';
import type { ServerHandlers, SocketPort } from './port';

export interface GameClient {
  connect: () => void;
  disconnect: () => void;
  /** Re-sync state from the server (e.g. when the tab becomes visible again). */
  resync: () => Promise<void>;
  createMatch: (options?: MatchOptions) => Promise<Reply<MatchView>>;
  joinMatch: (matchId: string) => Promise<Reply<MatchView>>;
  leaveMatch: (matchId: string) => Promise<Reply<undefined>>;
  selectCharacter: (matchId: string, characterId: CharacterId) => Promise<Reply<MatchView>>;
  /** `loadout` (7 draft-pool ids) saves the spellbook; it may be sent with `ready: false` as a draft. */
  setReady: (matchId: string, ready: boolean, loadout?: ActionId[]) => Promise<Reply<MatchView>>;
  submitAction: (
    view: MatchView,
    actionId: ActionId,
    prediction?: ActionCategory | null,
  ) => Promise<Reply<ActionAck>>;
  sendTaunt: (view: MatchView, taunt: TauntSendPayload['taunt']) => Promise<Reply<undefined>>;
  /** Cosmetic "Pet Savita Billi": tells the opponent's screen (fire and forget; never affects combat). */
  petCat: (matchId: string) => Promise<Reply<undefined>>;
  requestRematch: (matchId: string) => Promise<Reply<MatchView>>;
  forfeit: (matchId: string) => Promise<Reply<MatchView>>;
}

interface PendingSubmission {
  matchId: string;
  round: number;
  actionId: ActionId;
  prediction: ActionCategory | null;
  submissionId: string;
}

export interface GameClientDeps {
  port: SocketPort;
  dispatch: (action: AppAction) => void;
  audio: Pick<AudioManager, 'playSfx' | 'playDialogue'>;
  /** Called when the socket handshake is rejected so the app can re-check the session. */
  onAuthProblem?: () => void;
  isOnline?: () => boolean;
  /** Current match view (to detect a match that ended while we were disconnected). */
  getMatch?: () => MatchView | null;
  /** Loads a match summary from the history API (null on failure). */
  fetchSummary?: (matchId: string) => Promise<MatchSummary | null>;
}

type Failure = Extract<Reply<never>, { ok: false }>;
type RawAck<T> = { ok: true; data: T } | { ok: false; error: Failure['error'] };

function fromData<T>(res: RawAck<T>): Reply<T> {
  return res.ok ? { ok: true, data: res.data } : { ok: false, error: res.error };
}

function fromVoid(res: { ok: true } | { ok: false; error: Failure['error'] }): Reply<undefined> {
  return res.ok ? { ok: true, data: undefined } : { ok: false, error: res.error };
}

export function createGameClient(deps: GameClientDeps): GameClient {
  const { port, audio } = deps;
  // Once closed (logout / user switch) late acks and timers must not touch the shared reducer.
  let closed = false;
  const dispatch = (a: AppAction): void => {
    if (!closed) deps.dispatch(a);
  };
  const authProblem = (): void => {
    if (!closed) deps.onAuthProblem?.();
  };
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      const t = setTimeout(() => {
        timers.delete(t);
        resolve();
      }, ms);
      timers.add(t);
    });
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  /** Manual reconnect with backoff, for cases socket.io will not retry by itself. */
  const scheduleReconnect = (): void => {
    if (closed || reconnectTimer) return;
    const delay = Math.min(1000 * 2 ** reconnectAttempts, 10_000);
    reconnectAttempts += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!closed && !port.connected) port.open();
    }, delay);
  };
  const clearReconnect = (): void => {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    reconnectAttempts = 0;
  };
  const isOnline =
    deps.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  let pending: PendingSubmission | null = null;
  let everConnected = false;

  const setConnection = (status: ConnectionStatus): void => {
    dispatch({ type: 'connection/changed', status });
  };

  async function call<T>(fn: () => Promise<Reply<T>>, quiet = false): Promise<Reply<T>> {
    let reply: Reply<T>;
    try {
      reply = await fn();
    } catch {
      reply = NETWORK_FAILURE;
    }
    if (!reply.ok) {
      if (reply.error.code === 'unauthenticated') authProblem();
      if (!quiet) {
        dispatch({
          type: 'notice/set',
          kind: 'error',
          text: friendlyError(reply.error.code, reply.error.message),
        });
      }
    }
    return reply;
  }

  async function callView(fn: () => Promise<RawAck<MatchView>>): Promise<Reply<MatchView>> {
    const reply = await call(() => fn().then(fromData));
    if (reply.ok) dispatch({ type: 'match/state', view: reply.data });
    return reply;
  }

  async function applySnapshot(snapshot: LobbySnapshot): Promise<void> {
    // The open match vanished from the server snapshot: it may have ended while we were away
    // (missed match:finished). Look it up so the player still gets the Result screen.
    const prev = deps.getMatch?.() ?? null;
    let recovered: MatchSummary | null = null;
    if (!snapshot.match && prev && (prev.status === 'active' || prev.status === 'setup')) {
      recovered = (await deps.fetchSummary?.(prev.matchId).catch(() => null)) ?? null;
    }
    dispatch({ type: 'snapshot', snapshot });
    if (recovered && prev && recovered.status === 'completed') {
      dispatch({ type: 'match/recovered', view: prev, summary: recovered });
    }
    // A submission whose ack was lost may still need to reach the server: retry with the SAME
    // submissionId so the server can treat it idempotently.
    const m = snapshot.match;
    if (
      pending &&
      m &&
      m.matchId === pending.matchId &&
      m.round === pending.round &&
      m.phase === 'planning' &&
      m.yourLockedAction === null
    ) {
      void submitPending();
    } else if (pending && (!m || m.matchId !== pending.matchId || m.round !== pending.round)) {
      pending = null;
    } else if (pending && m?.yourLockedAction !== null) {
      pending = null;
    }
  }

  async function sync(): Promise<boolean> {
    let reply = await call(() => port.matchReconnect().then(fromData), true);
    if (!reply.ok) reply = await call(() => port.lobbyJoin().then(fromData), true);
    if (reply.ok) await applySnapshot(reply.data);
    return reply.ok;
  }

  /** A few quick attempts: one DB hiccup right after reconnecting must not leave stale state. */
  async function syncWithRetry(): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (closed || !port.connected) return false;
      if (await sync()) return true;
      await sleep(500 * (attempt + 1));
    }
    return false;
  }

  let syncing = false;
  /** Shows "connected" only once a snapshot was applied; keeps retrying while the socket is up. */
  async function syncUntilOk(): Promise<void> {
    if (syncing) return;
    syncing = true;
    try {
      while (!closed) {
        if (await syncWithRetry()) {
          setConnection('connected');
          return;
        }
        if (!port.connected) return;
        setConnection('reconnecting');
        await sleep(5000);
      }
    } finally {
      syncing = false;
    }
  }

  async function submitPending(): Promise<Reply<ActionAck>> {
    const p = pending;
    if (!p) return NETWORK_FAILURE;
    const reply = await call(() =>
      port
        .actionSubmit({
          matchId: p.matchId,
          round: p.round,
          actionId: p.actionId,
          submissionId: p.submissionId,
          ...(p.prediction !== null ? { prediction: p.prediction } : {}),
        })
        .then(fromData),
    );
    if (reply.ok) {
      pending = null;
      dispatch({ type: 'match/state', view: reply.data.view });
      audio.playSfx('lock');
    } else if (reply.error.code !== 'network') {
      // The server answered: the submission is settled (rejected, stale, already locked).
      pending = null;
      if (reply.error.code === 'stale_round' || reply.error.code === 'already_locked') {
        void sync();
      }
    }
    return reply;
  }

  const handlers: ServerHandlers = {
    'auth:ready': () => undefined,
    'lobby:state': (lobby) => {
      dispatch({ type: 'lobby/state', lobby });
    },
    'match:state': (view) => {
      dispatch({ type: 'match/state', view });
    },
    'match:started': (view) => {
      dispatch({ type: 'match/state', view });
    },
    'round:started': ({ matchId, round }) => {
      pending = pending && pending.round < round ? null : pending;
      dispatch({ type: 'round/started', matchId, round });
    },
    'opponent:action-locked': ({ matchId, round }) => {
      dispatch({ type: 'opponent/locked', matchId, round });
    },
    'round:resolved': ({ matchId, resolution, view }) => {
      pending = null;
      dispatch({ type: 'round/resolved', matchId, resolution, view });
      const plan = planResolution(resolution, view.yourSlot);
      for (const item of plan.items) {
        if (item.sfx) audio.playSfx(item.sfx, item.startMs);
      }
      for (const cue of eventCues(resolution.events)) audio.playSfx(cue.sfx, cue.delayMs + 400);
      for (const line of resolution.dialogue) void audio.playDialogue(line.audioAssetId);
    },
    'dialogue:triggered': ({ matchId, round, line }) => {
      dispatch({ type: 'dialogue/line', matchId, round, line });
    },
    'taunt:received': (taunt) => {
      dispatch({ type: 'taunt/received', taunt });
      void audio.playDialogue(taunt.audioAssetId);
    },
    'cat:petted': ({ matchId, fromSlot }) => {
      dispatch({ type: 'cat/petted', matchId, fromSlot });
    },
    'match:finished': ({ matchId, summary, leaderboard }) => {
      dispatch({ type: 'match/finished', matchId, summary, leaderboard });
    },
    'player:disconnected': ({ userId }) => {
      dispatch({ type: 'presence', userId, online: false });
    },
    'player:reconnected': ({ userId }) => {
      dispatch({ type: 'presence', userId, online: true });
    },
    'server:error': ({ code, message }) => {
      dispatch({ type: 'notice/set', kind: 'error', text: friendlyError(code, message) });
    },
  };

  let lastAuthCheck = 0;
  port.bind(handlers, {
    onConnect: () => {
      everConnected = true;
      clearReconnect();
      void syncUntilOk();
    },
    onDisconnect: (reason) => {
      // Never forfeit on a dropped connection: just show the banner and reconnect.
      if (reason === 'io client disconnect') {
        setConnection('offline');
        return;
      }
      setConnection(isOnline() ? 'reconnecting' : 'offline');
      if (reason === 'io server disconnect') {
        // socket.io does not retry after a server-initiated disconnect. Re-check the session
        // (a revoked one logs the user out and closes this client), else retry with backoff.
        authProblem();
        scheduleReconnect();
      }
    },
    onConnectError: (info) => {
      setConnection(isOnline() ? (everConnected ? 'reconnecting' : 'connecting') : 'offline');
      if (info && !info.active && info.message !== 'unauthenticated') {
        // A server middleware rejection (e.g. DB hiccup) is final for socket.io: retry ourselves.
        scheduleReconnect();
      }
      const now = Date.now();
      if (now - lastAuthCheck > 10_000) {
        lastAuthCheck = now;
        authProblem();
      }
    },
    onReconnectAttempt: () => {
      setConnection(isOnline() ? 'reconnecting' : 'offline');
    },
  });

  return {
    connect() {
      closed = false;
      if (!isOnline()) setConnection('offline');
      else setConnection(everConnected ? 'reconnecting' : 'connecting');
      port.open();
    },
    disconnect() {
      closed = true;
      clearReconnect();
      for (const t of timers) clearTimeout(t);
      timers.clear();
      port.close();
      pending = null;
    },
    async resync() {
      if (!port.connected) {
        clearReconnect();
        port.open();
        return;
      }
      await sync();
    },
    createMatch: (options) =>
      callView(() => port.matchCreate(options === undefined ? {} : { options })),
    joinMatch: (matchId) => callView(() => port.matchJoin({ matchId })),
    leaveMatch: async (matchId) => {
      const reply = await call(() => port.matchLeave({ matchId }).then(fromVoid));
      if (reply.ok) await sync();
      return reply;
    },
    selectCharacter: (matchId, characterId) =>
      callView(() => port.characterSelect({ matchId, characterId })),
    setReady: (matchId, ready, loadout) =>
      callView(() =>
        port.playerReady(loadout === undefined ? { matchId, ready } : { matchId, ready, loadout }),
      ),
    submitAction(view, actionId, prediction = null) {
      // Reuse the submissionId only when retrying the very same (match, round, action, guess).
      if (
        pending?.matchId !== view.matchId ||
        pending.round !== view.round ||
        pending.actionId !== actionId ||
        pending.prediction !== prediction
      ) {
        pending = {
          matchId: view.matchId,
          round: view.round,
          actionId,
          prediction,
          submissionId: newSubmissionId(),
        };
      }
      return submitPending();
    },
    sendTaunt: (view, taunt) =>
      call(() =>
        port.tauntSend({ matchId: view.matchId, round: view.round, taunt }).then(fromVoid),
      ),
    petCat: (matchId) => call(() => port.catPet({ matchId }).then(fromVoid), true),
    requestRematch: (matchId) => callView(() => port.rematchRequest({ matchId })),
    forfeit: (matchId) => callView(() => port.matchForfeit({ matchId })),
  };
}

export type { ClientErrorCode };

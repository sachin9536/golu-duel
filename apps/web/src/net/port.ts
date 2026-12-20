/** Narrow seam over socket.io-client so the game client can be unit-tested without a network. */
import { io, type Socket } from 'socket.io-client';
import type {
  ActionAck,
  ActionSubmitPayload,
  AckResponse,
  CharacterSelectPayload,
  ClientToServerEvents,
  LobbySnapshot,
  MatchCreatePayload,
  MatchRefPayload,
  MatchView,
  PlayerReadyPayload,
  ServerToClientEvents,
  TauntSendPayload,
} from '@golu/shared';

export type ServerHandlers = { [E in keyof ServerToClientEvents]: ServerToClientEvents[E] };

export interface Lifecycle {
  onConnect: () => void;
  onDisconnect: (reason: string) => void;
  /** `active` is false when socket.io gave up retrying (e.g. a server middleware rejection). */
  onConnectError: (info?: { message: string; active: boolean }) => void;
  onReconnectAttempt: () => void;
}

export interface SocketPort {
  readonly connected: boolean;
  bind: (handlers: ServerHandlers, lifecycle: Lifecycle) => void;
  open: () => void;
  close: () => void;
  lobbyJoin: () => Promise<AckResponse<LobbySnapshot>>;
  matchReconnect: () => Promise<AckResponse<LobbySnapshot>>;
  matchCreate: (p?: MatchCreatePayload) => Promise<AckResponse<MatchView>>;
  matchJoin: (p: MatchRefPayload) => Promise<AckResponse<MatchView>>;
  matchLeave: (p: MatchRefPayload) => Promise<AckResponse>;
  characterSelect: (p: CharacterSelectPayload) => Promise<AckResponse<MatchView>>;
  playerReady: (p: PlayerReadyPayload) => Promise<AckResponse<MatchView>>;
  actionSubmit: (p: ActionSubmitPayload) => Promise<AckResponse<ActionAck>>;
  tauntSend: (p: TauntSendPayload) => Promise<AckResponse>;
  catPet: (p: MatchRefPayload) => Promise<AckResponse>;
  rematchRequest: (p: MatchRefPayload) => Promise<AckResponse<MatchView>>;
  matchForfeit: (p: MatchRefPayload) => Promise<AckResponse<MatchView>>;
}

const ACK_TIMEOUT_MS = 10_000;

export function createSocketPort(): SocketPort {
  // Same origin; the Vite dev server proxies /socket.io. Auth is the HttpOnly session cookie.
  const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
    withCredentials: true,
    autoConnect: false,
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });
  const t = () => socket.timeout(ACK_TIMEOUT_MS);
  return {
    get connected() {
      return socket.connected;
    },
    bind(h, life) {
      socket.on('connect', life.onConnect);
      socket.on('disconnect', life.onDisconnect);
      socket.on('connect_error', (err) => {
        life.onConnectError({ message: err.message, active: socket.active });
      });
      socket.io.on('reconnect_attempt', life.onReconnectAttempt);
      socket.on('auth:ready', h['auth:ready']);
      socket.on('lobby:state', h['lobby:state']);
      socket.on('match:state', h['match:state']);
      socket.on('match:started', h['match:started']);
      socket.on('round:started', h['round:started']);
      socket.on('opponent:action-locked', h['opponent:action-locked']);
      socket.on('round:resolved', h['round:resolved']);
      socket.on('dialogue:triggered', h['dialogue:triggered']);
      socket.on('taunt:received', h['taunt:received']);
      socket.on('cat:petted', h['cat:petted']);
      socket.on('match:finished', h['match:finished']);
      socket.on('player:disconnected', h['player:disconnected']);
      socket.on('player:reconnected', h['player:reconnected']);
      socket.on('server:error', h['server:error']);
    },
    open() {
      socket.connect();
    },
    close() {
      socket.disconnect();
    },
    lobbyJoin: () => t().emitWithAck('lobby:join', {}),
    matchReconnect: () => t().emitWithAck('match:reconnect', {}),
    matchCreate: (p) => t().emitWithAck('match:create', p ?? {}),
    matchJoin: (p) => t().emitWithAck('match:join', p),
    matchLeave: (p) => t().emitWithAck('match:leave', p),
    characterSelect: (p) => t().emitWithAck('character:select', p),
    playerReady: (p) => t().emitWithAck('player:ready', p),
    actionSubmit: (p) => t().emitWithAck('action:submit', p),
    tauntSend: (p) => t().emitWithAck('taunt:send', p),
    catPet: (p) => t().emitWithAck('cat:pet', p),
    rematchRequest: (p) => t().emitWithAck('match:rematch-request', p),
    matchForfeit: (p) => t().emitWithAck('match:forfeit', p),
  };
}

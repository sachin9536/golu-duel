import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@golu/shared';

/** A Socket.IO room/broadcast operator for the typed server. */
export type Emitter = ReturnType<Server<ClientToServerEvents, ServerToClientEvents>['to']>;

export type Target = { user: string } | { match: string } | 'lobby';

export type ServerPayloads = {
  [K in keyof ServerToClientEvents]: Parameters<ServerToClientEvents[K]>[0];
};

export interface OutboundOf<K extends keyof ServerPayloads> {
  target: Target;
  event: K;
  payload: ServerPayloads[K];
  /** Emits this event on a broadcast operator for `target` (kept non-generic for type safety). */
  send: (op: Emitter) => void;
}

/** A server->client event the service wants delivered after its transaction committed. */
export type Outbound = { [K in keyof ServerPayloads]: OutboundOf<K> }[keyof ServerPayloads];

export interface Effects {
  out: Outbound[];
  /** Put these users' sockets into the match room. */
  join?: { matchId: string; userIds: string[] };
  /** Remove every socket from the match room (match is over). */
  leave?: { matchId: string };
}

export interface Done<T> {
  data: T;
  effects: Effects;
}

type P<K extends keyof ServerPayloads> = ServerPayloads[K];

/** Non-generic constructors keep every payload checked against the shared contract. */
export const outbound = {
  lobbyState: (payload: P<'lobby:state'>): Outbound => ({
    target: 'lobby',
    event: 'lobby:state',
    payload,
    send: (op) => {
      op.emit('lobby:state', payload);
    },
  }),
  matchState: (userId: string, payload: P<'match:state'>): Outbound => ({
    target: { user: userId },
    event: 'match:state',
    payload,
    send: (op) => {
      op.emit('match:state', payload);
    },
  }),
  matchStarted: (userId: string, payload: P<'match:started'>): Outbound => ({
    target: { user: userId },
    event: 'match:started',
    payload,
    send: (op) => {
      op.emit('match:started', payload);
    },
  }),
  roundStarted: (userId: string, payload: P<'round:started'>): Outbound => ({
    target: { user: userId },
    event: 'round:started',
    payload,
    send: (op) => {
      op.emit('round:started', payload);
    },
  }),
  opponentLocked: (userId: string, payload: P<'opponent:action-locked'>): Outbound => ({
    target: { user: userId },
    event: 'opponent:action-locked',
    payload,
    send: (op) => {
      op.emit('opponent:action-locked', payload);
    },
  }),
  roundResolved: (userId: string, payload: P<'round:resolved'>): Outbound => ({
    target: { user: userId },
    event: 'round:resolved',
    payload,
    send: (op) => {
      op.emit('round:resolved', payload);
    },
  }),
  dialogue: (userId: string, payload: P<'dialogue:triggered'>): Outbound => ({
    target: { user: userId },
    event: 'dialogue:triggered',
    payload,
    send: (op) => {
      op.emit('dialogue:triggered', payload);
    },
  }),
  taunt: (matchId: string, payload: P<'taunt:received'>): Outbound => ({
    target: { match: matchId },
    event: 'taunt:received',
    payload,
    send: (op) => {
      op.emit('taunt:received', payload);
    },
  }),
  catPetted: (matchId: string, payload: P<'cat:petted'>): Outbound => ({
    target: { match: matchId },
    event: 'cat:petted',
    payload,
    send: (op) => {
      op.emit('cat:petted', payload);
    },
  }),
  matchFinished: (userId: string, payload: P<'match:finished'>): Outbound => ({
    target: { user: userId },
    event: 'match:finished',
    payload,
    send: (op) => {
      op.emit('match:finished', payload);
    },
  }),
};

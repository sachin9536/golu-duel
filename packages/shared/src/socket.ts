/**
 * Socket.IO contract. Client payloads are validated with these Zod schemas at the server
 * boundary. The sender's identity always comes from the authenticated session, never a payload.
 */
import { z } from 'zod';
import { ACTION_CATEGORIES, ACTION_IDS, CHARACTER_IDS } from '@golu/combat-engine';
import type {
  LeaderboardView,
  LobbyState,
  MatchSummary,
  MatchView,
  RoundResolutionView,
  TauntBroadcast,
  PublicUser,
} from './views.js';
import type { DialogueLine } from './dialogue.js';

export const CLIENT_EVENTS = {
  lobbyJoin: 'lobby:join',
  matchCreate: 'match:create',
  matchJoin: 'match:join',
  matchLeave: 'match:leave',
  characterSelect: 'character:select',
  playerReady: 'player:ready',
  actionSubmit: 'action:submit',
  tauntSend: 'taunt:send',
  rematchRequest: 'match:rematch-request',
  matchForfeit: 'match:forfeit',
  matchReconnect: 'match:reconnect',
} as const;

export const SERVER_EVENTS = {
  authReady: 'auth:ready',
  lobbyState: 'lobby:state',
  matchState: 'match:state',
  matchStarted: 'match:started',
  roundStarted: 'round:started',
  opponentActionLocked: 'opponent:action-locked',
  roundResolved: 'round:resolved',
  dialogueTriggered: 'dialogue:triggered',
  tauntReceived: 'taunt:received',
  matchFinished: 'match:finished',
  playerDisconnected: 'player:disconnected',
  playerReconnected: 'player:reconnected',
  serverError: 'server:error',
} as const;

const matchId = z.uuid();
const round = z.number().int().min(1).max(10_000);

export const EmptyPayloadSchema = z.object({}).strict();
export const MatchRefSchema = z.object({ matchId }).strict();
export const CharacterSelectSchema = z
  .object({ matchId, characterId: z.enum(CHARACTER_IDS) })
  .strict();
export const PlayerReadySchema = z.object({ matchId, ready: z.boolean() }).strict();
export const ActionSubmitSchema = z
  .object({
    matchId,
    round,
    actionId: z.enum(ACTION_IDS),
    /** Optional hidden guess of the opponent's action category (costs 1 extra mana). */
    prediction: z.enum(ACTION_CATEGORIES).nullable().optional(),
    /** Client-generated idempotency key for this submission. */
    submissionId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  })
  .strict();
export const TauntSendSchema = z
  .object({
    matchId,
    round,
    taunt: z.discriminatedUnion('kind', [
      z
        .object({ kind: z.literal('phrase'), phraseId: z.string().regex(/^[a-z0-9_]{1,64}$/) })
        .strict(),
      z.object({ kind: z.literal('custom'), tauntId: z.uuid() }).strict(),
    ]),
  })
  .strict();

export type MatchRefPayload = z.infer<typeof MatchRefSchema>;
export type CharacterSelectPayload = z.infer<typeof CharacterSelectSchema>;
export type PlayerReadyPayload = z.infer<typeof PlayerReadySchema>;
export type ActionSubmitPayload = z.infer<typeof ActionSubmitSchema>;
export type TauntSendPayload = z.infer<typeof TauntSendSchema>;

export const ERROR_CODES = [
  'invalid_payload',
  'unauthenticated',
  'forbidden',
  'not_found',
  'no_open_match',
  'match_already_open',
  'match_full',
  'not_in_match',
  'wrong_phase',
  'not_ready_to_start',
  'stale_round',
  'already_locked',
  'action_rejected',
  'taunt_limit',
  'unknown_taunt',
  'rate_limited',
  'internal_error',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type AckResponse<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: { code: ErrorCode; message: string; reason?: string } };

export interface ActionAck {
  /** True when this was an idempotent replay of an already-locked identical submission. */
  duplicate: boolean;
  view: MatchView;
}

export interface LobbySnapshot {
  lobby: LobbyState;
  match: MatchView | null;
}

/** Typed Socket.IO maps (usable with Server<ClientToServerEvents, ServerToClientEvents>). */
export interface ClientToServerEvents {
  'lobby:join': (
    payload: Record<string, never>,
    ack: (res: AckResponse<LobbySnapshot>) => void,
  ) => void;
  'match:create': (
    payload: Record<string, never>,
    ack: (res: AckResponse<MatchView>) => void,
  ) => void;
  'match:join': (payload: MatchRefPayload, ack: (res: AckResponse<MatchView>) => void) => void;
  'match:leave': (payload: MatchRefPayload, ack: (res: AckResponse) => void) => void;
  'character:select': (
    payload: CharacterSelectPayload,
    ack: (res: AckResponse<MatchView>) => void,
  ) => void;
  'player:ready': (payload: PlayerReadyPayload, ack: (res: AckResponse<MatchView>) => void) => void;
  'action:submit': (
    payload: ActionSubmitPayload,
    ack: (res: AckResponse<ActionAck>) => void,
  ) => void;
  'taunt:send': (payload: TauntSendPayload, ack: (res: AckResponse) => void) => void;
  'match:rematch-request': (
    payload: MatchRefPayload,
    ack: (res: AckResponse<MatchView>) => void,
  ) => void;
  'match:forfeit': (payload: MatchRefPayload, ack: (res: AckResponse<MatchView>) => void) => void;
  'match:reconnect': (
    payload: Record<string, never>,
    ack: (res: AckResponse<LobbySnapshot>) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'auth:ready': (payload: { user: PublicUser }) => void;
  'lobby:state': (payload: LobbyState) => void;
  'match:state': (payload: MatchView) => void;
  'match:started': (payload: MatchView) => void;
  'round:started': (payload: { matchId: string; round: number }) => void;
  'opponent:action-locked': (payload: { matchId: string; round: number }) => void;
  'round:resolved': (payload: {
    matchId: string;
    resolution: RoundResolutionView;
    view: MatchView;
  }) => void;
  'dialogue:triggered': (payload: { matchId: string; round: number; line: DialogueLine }) => void;
  'taunt:received': (payload: TauntBroadcast) => void;
  'match:finished': (payload: {
    matchId: string;
    summary: MatchSummary;
    leaderboard: LeaderboardView;
  }) => void;
  'player:disconnected': (payload: { userId: string }) => void;
  'player:reconnected': (payload: { userId: string }) => void;
  'server:error': (payload: { code: ErrorCode; message: string }) => void;
}

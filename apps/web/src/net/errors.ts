import type { ErrorCode } from '@golu/shared';

export type ClientErrorCode = ErrorCode | 'network';

export type Reply<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ClientErrorCode; message: string; reason?: string } };

const FRIENDLY: Partial<Record<ClientErrorCode, string>> = {
  network: 'No response from the server. Check your connection and try again.',
  unauthenticated: 'Your session has ended. Please sign in again.',
  forbidden: 'You are not allowed to do that.',
  not_found: 'That match could not be found.',
  no_open_match: 'There is no open match right now.',
  match_already_open: 'A match is already open. Join it from the lobby.',
  match_full: 'That match is already full.',
  not_in_match: 'You are not part of that match.',
  wrong_phase: 'That is not possible in the current phase of the match.',
  not_ready_to_start: 'Both players need to pick a character and be ready first.',
  stale_round: 'That round has already moved on. Your screen has been refreshed.',
  already_locked: 'You already locked in an action this round.',
  action_rejected: 'That action is not available right now.',
  taunt_limit: 'You can only send one taunt per round.',
  unknown_taunt: 'That taunt is no longer available.',
  rate_limited: 'Slow down a little and try again.',
  internal_error: 'The server had a problem. Please try again.',
  invalid_payload: 'The server did not understand that request.',
};

export function friendlyError(code: ClientErrorCode, fallback?: string): string {
  return FRIENDLY[code] ?? fallback ?? 'Something went wrong.';
}

export const NETWORK_FAILURE = {
  ok: false,
  error: { code: 'network', message: friendlyError('network') },
} as const;

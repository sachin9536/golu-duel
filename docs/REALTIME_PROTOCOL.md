# Realtime protocol (Socket.IO) and match HTTP API

Source of truth for types: `packages/shared/src/socket.ts`, `views.ts`, `http.ts`. Server code: `apps/server/src/realtime`, `apps/server/src/matches`, `apps/server/src/http`.

## Connection

- The handshake reuses the HTTP session cookie (`golu.sid`). It is rejected (`connect_error` message `unauthenticated`) without a valid session for an enabled user. The `Origin` header must be in `APP_ORIGIN` (checked in `allowRequest`). A missing Origin is accepted only for same-origin polling GETs: `Sec-Fetch-Site: same-origin`, or, when that header is absent (iOS < 16.4), a `Referer` whose origin is in `APP_ORIGIN`. A DB failure during the handshake yields `connect_error` message `server_error` (the client retries); an invalid session yields `unauthenticated`. `maxHttpBufferSize` is 16 KB.
- After connecting the server joins the socket to rooms `lobby`, `user:<id>` and (if the user belongs to an open match) `match:<id>`, then emits `auth:ready {user}` and, when the user just came online, `lobby:state` to everyone.
- Every client event re-checks that the session row still exists and the user is enabled. Otherwise the ack is `{ok:false, error:{code:'unauthenticated'}}` and the socket is disconnected. HTTP logout disconnects the sockets of that session. Because the accounts CLI runs in a separate process, the server also re-validates every live socket every 30 s and disconnects those whose session row is gone/expired or whose user is disabled.
- Each socket has a token bucket (burst 40, 10 events/s). Over budget -> ack `rate_limited` without any DB work; 20 consecutive rejected events disconnect the socket. Payloads are Zod-validated before the session DB check.
- After `io server disconnect` or a middleware-rejected handshake (other than `unauthenticated`) socket.io does not reconnect; the web client re-checks the session and reconnects itself with backoff (1 s to 10 s). `connected` is only shown after a snapshot was applied (sync is retried).
- Every payload is validated with the shared Zod schemas (`invalid_payload`). A missing or non-function ack is tolerated. Handler exceptions become `internal_error` acks with a generic message.
- Disconnecting / backgrounding never changes match state (no forfeit, no timers). `player:disconnected` / `player:reconnected` `{userId}` go to the match room; `lobby:state` carries `online` flags.

## Acks and events

All client events use acks (`AckResponse`). `lobby:join` and `match:reconnect` return `LobbySnapshot {lobby, match}` where `match` is the viewer's `MatchView` of the open match (or null). Call `match:reconnect` after every (re)connect; it is the recovery path if a broadcast was missed (views carry `lastResolution`).

| Client event               | Ack data                                                    | Errors (besides invalid_payload / unauthenticated / internal_error)                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `match:create`             | MatchView                                                   | match_already_open                                                                                                                                                                                                        |
| `match:join`               | MatchView                                                   | not_found, match_full, wrong_phase                                                                                                                                                                                        |
| `match:leave` (setup only) | -                                                           | not_found, not_in_match, wrong_phase                                                                                                                                                                                      |
| `character:select`         | MatchView (resets your ready flag if the character changed) | not_in_match, wrong_phase                                                                                                                                                                                                 |
| `player:ready {ready}`     | MatchView                                                   | not_ready_to_start (no character), wrong_phase                                                                                                                                                                            |
| `action:submit`            | `{duplicate, view}`                                         | stale_round, already_locked, action_rejected (`reason` = engine rejection reason, including `prediction_unavailable` and `insufficient_mana` when the +1 prediction surcharge is unaffordable), wrong_phase, not_in_match |
| `taunt:send`               | -                                                           | unknown_taunt, taunt_limit, stale_round, wrong_phase                                                                                                                                                                      |
| `match:forfeit`            | MatchView                                                   | wrong_phase, not_in_match                                                                                                                                                                                                 |
| `match:rematch-request`    | MatchView                                                   | wrong_phase (match not completed, or its rematch child was cancelled/finished), not_in_match, match_already_open (another match is open; the request is not persisted)                                                    |

`match:rematch-request` ack: the NEW setup match view once it was created (second request), otherwise the completed match view with `players[].rematchRequested`. A repeated request after the rematch exists returns the new match.

## Emission order

- Setup change (join/select/ready/leave/rematch): `match:state` to each player (own view), then `lobby:state` to the lobby when the lobby summary changed. Start: `match:started` then `match:state` to each player, then `lobby:state`.
- Lock (first submit of a round): ack to the submitter; `opponent:action-locked {matchId, round}` to the opponent only. The action itself is never sent.
- Resolution (second submit, same transaction): ack to the submitter (view already post-resolution), then to each player `round:resolved {matchId, resolution:{round, events, dialogue}, view}` (own view), then one `dialogue:triggered` per line, then either `round:started {matchId, round}` (next round) or, if finished, `match:finished {matchId, summary, leaderboard}` per player followed by `lobby:state`. The next round's start events close the resolved round's event list in this order: `ROUND_STARTED`, then on event rounds `ROUND_EVENT`, then any `EVENT_EFFECT`.
- Forfeit: `match:state` (completed view), `match:finished`, `lobby:state`; ack carries the completed view.
- `taunt:received` is emitted to the match room (both players, including the sender).
- All broadcasts are sent after the DB commit; the ack is sent before the broadcasts of the same call.

## Rules 2.0.0 additions

- **`action:submit` payload** gains `prediction?: 'attack' | 'defence' | 'utility' | 'ultimate' | null` (strict schema; any other value is `invalid_payload`). A prediction costs 1 extra mana and needs `predictionReadyOnRound <= round`. It is stored with the private commitment and never sent to the opponent before resolution: not in `match:state`, not in `opponent:action-locked`, not in a reconnect snapshot. The sender's own `MatchView.yourLockedPrediction` echoes it. After resolution `ACTION_REVEALED.prediction` carries both players' predictions.
- **`MatchView` new fields:** `arena: {id}` (display text is in the shared catalogue), `roundEvent: RoundEvent | null` (event of the current round; null in setup, on non-event rounds and when finished), `yourLockedPrediction`, `players[].catSkin`, `players[].combat.passive` (`{stacks, unbreakableUsed, elusiveRound}`), `players[].combat.predictionReadyOnRound`, and `availableActions[].category` (`manaCost` is the effective cost this round, without the surcharge). `LobbyMatchSummary.arenaId` and `MatchSummary.arenaId` (null for pre-2.0.0 matches).
- **New resolution events** (inside `round:resolved.resolution.events`): `ROUND_EVENT`, `EVENT_EFFECT`, `PREDICTION_RESOLVED`, `DECOY_TRIGGERED`, `FAKE_ULTIMATE_REVEALED`, `SPELL_REFLECTED`, `PASSIVE_TRIGGERED`; `ACTION_REVEALED` gains `prediction`, `MANA_SPENT` gains `predictionSurcharge`.
- **Dialogue triggers:** `PREDICTION_CORRECT`, `PREDICTION_WRONG`, `DECOY_TRIGGERED`, `FAKE_ULTIMATE_PUNISH`, `SPELL_REFLECTED`, `CHARACTER_ULTIMATE_CAST`, `ROUND_EVENT_ANNOUNCED`, `COMEBACK` are derived from events; `ARENA_INTRO` has no event and is produced client-side with `arenaIntroDialogue(arenaId)`.
- **Profile settings** (`PATCH /api/profile {settings}`) additionally accept `masterVolume` (0..1) and `catSkin` (`classic | royal | shadow | fire | frost`).

## Rules the server enforces

- Slot = `users.slot`; engine player index = slot - 1. `MatchView.players` is indexed by slot - 1. `players[0]` is a placeholder with `joined:false` while slot 1 has not joined (the tuple type cannot be null); `players[1]` is null while slot 2 has not joined. `joined` is an additive optional field.
- Round is resolved exactly once: per-match in-process mutex + transaction with `SELECT ... FOR UPDATE` on the match and round rows + `state_version` guarded update. `state_version` is 1 at start and +1 per resolved round (and +1 on forfeit).
- Submission idempotency: same `submissionId`, same action and same prediction while already locked -> ok with `duplicate:true`; anything else -> `already_locked`.
- Taunts: one manual taunt per player per round (atomic conditional UPDATE). Phrase taunts must be `manual && enabled` catalogue phrases; custom taunts must belong to the sender and be enabled. Text is resolved on the server and sent as a plain string (render as text only).
- `matches.player_one_id` / `player_two_id` are creator / joiner order, NOT slot; `match_players.slot` is authoritative.

## HTTP (all behind session auth; state-changing requests also need an allow-listed Origin)

- `GET /api/taunts` -> `CustomTaunt[]` (seeds `SAMPLE_TAUNTS` once per user, tracked by `player_profiles.settings_json.samplesSeeded`). `POST /api/taunts {text}` -> 201 `CustomTaunt` (409 `{error:'taunt_limit_reached'}` at 30). `PATCH /api/taunts/:id {text?, enabled?}` -> `CustomTaunt`. `DELETE /api/taunts/:id` -> 204. Other users' ids -> 404, invalid uuid -> 400, writes limited to 20/min per user (429 `{error:'rate_limited'}`).
- `GET /api/matches?limit&before` -> `MatchSummary[]` (completed only, newest first; `before` is an ISO datetime compared with `completedAt`). `GET /api/matches/:id` -> `MatchDetail` (completed only, else 404; invalid uuid 400).
- `GET /api/stats` -> `LeaderboardView` (both players, zeros when no matches).

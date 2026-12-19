# Golu Duel — Technical Design

**Document status:** Recommended initial architecture  
**Goal:** Keep a small private multiplayer game reliable, secure and straightforward to maintain.

## 1. Architecture summary

Use a simple TypeScript monorepo with a browser client and one authoritative Node.js server.

| Layer           | Recommended technology                                       | Responsibility                                              |
| --------------- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| Web client      | React + TypeScript + Vite                                    | Lobby, login, settings, match history and responsive UI     |
| 2D arena        | Phaser 3                                                     | Character presentation, spell effects and arena animations  |
| Styling         | CSS modules / regular CSS with design tokens                 | Responsive interface and touch-friendly layout              |
| Server          | Node.js + TypeScript + Express                               | Authentication, HTTP endpoints, sessions and static hosting |
| Realtime        | Socket.IO                                                    | Private lobby updates, action lock-in and combat events     |
| Combat          | Pure TypeScript package                                      | Deterministic, testable game rules                          |
| Database        | Supabase-hosted PostgreSQL                                   | Accounts, sessions, matches, rounds, events and taunts      |
| Database access | `pg` + Drizzle ORM                                           | Typed SQL access and migrations                             |
| Validation      | Zod                                                          | Runtime validation for HTTP and socket payloads             |
| Tests           | Vitest; Supertest and Socket.IO client for integration tests | Unit, API and multiplayer behavior                          |

Use the latest supported Node.js LTS available when the project is initialized. Confirm the installed version and pin the chosen supported LTS version in `.nvmrc` and `package.json` engines. Do not assume a non-LTS runtime.

## 2. Why one production web origin

For the first release, deploy one Node web service that:

- serves the built React application,
- exposes the HTTP API,
- hosts the Socket.IO endpoint,
- connects to Supabase PostgreSQL.

This keeps browser sessions and WebSockets on the same origin. It avoids unnecessary cross-site cookie/CORS complexity, which is especially helpful for iOS Safari. In development, Vite proxies `/api` and `/socket.io` to the local Node server.

A separate frontend host can be considered later, but is not needed for two players.

## 3. Suggested repository structure

```text
golu-duel/
├── CLAUDE.md
├── README.md
├── package.json                 # npm workspaces and root scripts
├── package-lock.json
├── .nvmrc
├── .gitignore
├── .env.example
├── apps/
│   ├── web/
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   └── src/
│   │       ├── app/
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── lobby/
│   │       │   ├── characters/
│   │       │   ├── battle/
│   │       │   ├── history/
│   │       │   └── settings/
│   │       ├── game/             # Phaser scene and rendering adapters
│   │       ├── components/
│   │       ├── styles/
│   │       └── main.tsx
│   └── server/
│       └── src/
│           ├── app.ts
│           ├── server.ts
│           ├── config/
│           ├── auth/
│           ├── http/
│           ├── realtime/
│           ├── matches/
│           ├── persistence/
│           └── observability/
├── packages/
│   ├── shared/
│   │   └── src/                  # shared types, schemas, event names
│   └── combat-engine/
│       ├── src/                  # pure game rules and data
│       └── tests/
├── drizzle/                      # database schema and migrations
└── docs/
    └── ...
```

Keep the first scaffold small. Do not create empty files for every possible future feature if they add no value yet.

## 4. Frontend responsibilities

### React

React owns:

- routing and screen layout,
- login form,
- lobby and character selection,
- health/mana/status HUD,
- spell/action selection,
- lock-in and waiting states,
- dialogue and taunt UI,
- match result/history/settings.

### Phaser

Phaser is limited to the 2D arena and its visual effects:

- background and character sprites,
- idle/attack/hurt/defence animations,
- projectiles and spell effects,
- floating damage numbers,
- optional screen shake and particles.

Phaser must not own authoritative health, mana, turn, cooldown or damage state. It renders structured events from React/server state. Start with original simple placeholders and replace them with properly licensed or supplied assets later.

### Responsive design

- Support phone portrait and landscape; do not hard-lock orientation.
- Use an adaptive arena layout and responsive HTML controls.
- Touch controls must perform every essential action.
- Do not rely on hover or keyboard shortcuts.
- Preserve aspect ratio of sprites.
- Respect device safe areas and reduced-motion settings.
- Test on real iOS and Android browsers when possible.

## 5. Backend responsibilities

The server is the source of truth for:

- authentication and session identity,
- the two-account allowlist,
- lobby membership and match ownership,
- character selection validation,
- action availability and submission locks,
- all combat calculations,
- resources, cooldowns and status effects,
- RNG outcomes,
- win/draw results,
- match history and event persistence.

Never accept client-provided health, mana, shield, damage, cooldown, winner or final match state.

## 6. Authentication for exactly two accounts

The product requires username/password entry and exactly two known accounts, with no public registration.

Recommended initial implementation:

- Store the two provisioned users in a `users` table.
- Store only Argon2id password hashes, never plaintext passwords.
- Provide a private seed/admin script to create or rotate the two accounts. Do not expose account creation as a public endpoint.
- Verify username/password on the server over HTTPS.
- Use server-managed sessions with an opaque, signed session cookie.
- Store sessions in PostgreSQL using a session store such as `connect-pg-simple`.
- Cookie settings: `HttpOnly`, `Secure` in production, `SameSite=Lax`, and a narrow path/domain configuration.
- Rotate the session identifier after successful login.
- Rate-limit login attempts and return generic authentication errors.
- Destroy the session on logout.
- Protect state-changing HTTP operations using same-origin/Origin checks and an appropriate CSRF strategy.
- Reuse the authenticated HTTP session for Socket.IO handshake authentication.
- Check the authenticated account on every privileged socket event.

Do not store session tokens in `localStorage`. Do not trust a `userId` passed in a request body or socket event. Never log passwords, cookies or session IDs.

If the implementation uses a different managed-auth approach, it must still preserve username-based login UX, two-account allowlisting, no public registration, server-side authorization and secure cookie/session handling. Explain the trade-off before changing this decision.

## 7. Database and persistence

Use Supabase as managed PostgreSQL, not as a reason to expose privileged database access to the browser. Only the Node server connects to the database.

Suggested tables (refine when implementing migrations):

### `users`

- `id` (UUID primary key)
- `username` (unique, normalized)
- `password_hash`
- `created_at`
- `last_login_at`
- `is_enabled`

### `player_profiles`

- `user_id` (FK to users)
- `display_name`
- `avatar_id`
- `settings_json`

### `matches`

- `id` (UUID)
- `status` (waiting, active, completed, draw, abandoned)
- `player_one_id`
- `player_two_id`
- `winner_id` (nullable)
- `started_at`
- `completed_at`
- `current_round`
- `state_version`
- `rules_version`
- `arena_id` (text, nullable; added by migration `0002_add_match_arena`, an additive `ADD COLUMN`; NULL for matches created before rules 2.0.0)
- `options_json` (jsonb NOT NULL DEFAULT `'{}'`; migration `0003_add_match_options_timer`; `{mode, turnSeconds}`, `{}` means standard / no timer)

### `match_players`

- `match_id`
- `user_id`
- `character_id`
- `final_health`
- `damage_dealt`
- `damage_received`
- `loadout_json` (jsonb, nullable; migration 0003; the player's 7 saved draft picks, private until the match starts)

### `match_rounds`

- `match_id`
- `round_number`
- `phase`
- private server-side action commitments for each player
- resulting state snapshot or state reference
- `rng_seed` or recorded RNG result metadata
- `resolved_at`
- `deadline_at` (timestamptz, nullable; migration 0003; turn-timer deadline, NULL when the match has no timer). A partial index covers planning rows with a deadline.

Action commitments are private server data. Never expose the opponent's pending action through public match snapshots or socket events.

### `match_events`

- `id`
- `match_id`
- `round_number`
- `sequence_number`
- `event_type`
- `payload_json`
- `created_at`

### `player_taunts`

- `id`
- `user_id`
- `text`
- `enabled`
- `created_at`

Use constraints and indexes for player IDs, match status, timestamps and event ordering. Use migrations checked into source control.

## 7A. Local development database and production compatibility

The application must be fully developable locally without requiring the owner to create a Supabase project first. Use PostgreSQL for both local and hosted environments so schema, migrations and SQL behavior stay aligned.

- Provide a `docker-compose.yml` (or `compose.yaml`) for a local PostgreSQL instance with a named volume and health check.
- The server connects through `DATABASE_URL`; do not hardcode credentials.
- Keep the Drizzle schema and migrations identical for local PostgreSQL and Supabase-hosted PostgreSQL.
- Document a one-command local database start and migration workflow.
- Never expose `DATABASE_URL` to the Vite/browser bundle.
- Production Supabase setup remains environment-based. If production credentials are unavailable, the complete local application must still work and production deployment must be documented as awaiting owner-provided credentials.
- Do not silently substitute an in-memory database for persistence. Tests may use isolated test databases or controlled test doubles.

## 8. Match state, transactions and reconnects

- There are only two players, so a single Node service instance is sufficient for v1.
- Persist accepted action commitments privately and persist each resolved round in a database transaction.
- Resolution must be idempotent: the same round cannot be resolved or recorded twice.
- Use a round number and state version to reject stale/duplicate submissions.
- On reconnect, authenticate the socket and return a player-safe snapshot. Never return the opponent's pending action.
- If one player disconnects, keep the match state; show the other player a disconnected/waiting message.
- Do not automatically award a win merely because a mobile browser was backgrounded.
- A single server instance avoids the need for Redis or a Socket.IO adapter in v1. Document that horizontal scaling would require shared Socket.IO coordination and careful match locking.

### Rules 2.0.0 persistence notes

- **Arena.** The server picks the arena with `node:crypto` `randomInt` over `ARENA_POOL` when it inserts the match row (create and rematch), stores it in `matches.arena_id`, and passes it to `createInitialState` when both players are ready. `MatchView.arena` and `LobbyMatchSummary.arenaId` show it during character select.
- **State normalisation.** `parseMatchState` (`apps/server/src/matches/guards.ts`) validates the stored JSON and runs the engine's `normalizeState`, so a 1.0.x `state_json` (no `arenaId`, `roundEvent`, `passive` or `predictionReadyOnRound`) continues as a 2.0.0 match in `moonlit_plains`. It is idempotent; the next write stores the upgraded state with `rulesVersion` 2.0.0.
- **Event draws.** `resolveInTx` uses one recording random source for `resolveRound` and `startNextRound`; `match_rounds.rng_draws` of the resolved round holds the resolution draws followed by the next round's event draws. The `ROUND_EVENT` / `EVENT_EFFECT` events are stored in `match_events` with the resolved round's events.
- **Prediction.** Stored privately in `p1_action` / `p2_action` as `{actionId, prediction}`.
- **Cat skin / volume.** `player_profiles.settings_json.catSkin` and `masterVolume`.

### Rules 2.1.0 persistence notes

- **Migration 0003** (`drizzle/0003_add_match_options_timer.sql`) is additive: `matches.options_json`, `match_rounds.deadline_at`, `match_players.loadout_json` and the partial index `match_rounds_deadline_idx`. No data is rewritten.
- **Loadouts.** Saved in `match_players.loadout_json` at `player:ready` (or the recommended spellbook when none was sent); when both players are ready they are passed to `createInitialState`, written into `state_json`, and become public in views. The view builder never copies the opponent's `loadout_json`: their `loadout` is `null` while `status = 'setup'`.
- **Turn timer.** `MatchService.deadlineFor` stores `now + turnSeconds` in `match_rounds.deadline_at` whenever a round row is inserted (match start and `resolveInTx`). `MatchService.expireOverdue(matchId?)` selects planning rounds of active matches whose deadline has passed, and for each takes the per-match mutex and a `SELECT ... FOR UPDATE` transaction, re-checks (still the current round, still planning, deadline passed), writes `hesitate` for unlocked players and calls `resolveInTx`, the same path as a normal second lock, so a round can be resolved only once whoever gets there first. `createRealtime` runs the sweep every 2 s (`turnSweepMs`, `setInterval` + `unref`, cleared and awaited in `close()`, overlapping ticks skipped) and calls `expireOverdue(matchId)` before building a `lobby:join` / `match:reconnect` snapshot, so a reconnect never shows a stale planning view. The deadline is only in the database; nothing is held in memory, so a restart simply resumes the sweep. The service clock is injectable (`now`) for tests.
- **Stored actions.** `match_rounds.p1_action/p2_action` may hold `{actionId: 'hesitate', prediction: null}`; `parseStoredAction` reads it for resolution while client-facing parsing (`parseSubmittedAction`) still rejects it.
- **Old matches.** `normalizeState` adds `options` (standard, no timer), `maxHealth` 100, an unrestricted hand, no hazard warning and no sudden death; `options_json = '{}'` reads as standard; rounds without `deadline_at` never expire.

## 9. Socket.IO event contract

Keep event names and Zod payload schemas in the shared package. Suggested client-to-server events:

- `lobby:join`
- `match:create`
- `match:join`
- `character:select`
- `player:ready`
- `action:submit`
- `taunt:send`
- `match:rematch-request`
- `match:reconnect`

Suggested server-to-client events:

- `auth:ready`
- `lobby:state`
- `match:state`
- `match:started`
- `round:started`
- `opponent:action-locked`
- `round:resolved`
- `dialogue:triggered`
- `taunt:received`
- `match:finished`
- `player:disconnected`
- `player:reconnected`
- `server:error`

The exact payload schemas must be created in code and documented. Avoid emitting secret action IDs or hidden pending selections to the opponent. The server must derive the sender identity from the authenticated session.

## 10. Combat engine boundary

The `packages/combat-engine` package should be pure TypeScript.

It should accept typed match state, two validated actions, character/ability configuration and an injected deterministic random source. It returns a new state and ordered combat events.

It must not import:

- React,
- Phaser,
- Express,
- Socket.IO,
- database clients,
- browser APIs.

The server orchestrates persistence and networking around the engine. The browser consumes the events for presentation only.

## 11. Testing strategy

- Unit tests for every combat rule and edge case using fixed test seeds.
- Schema tests for invalid network payloads.
- Auth tests for valid login, wrong password, disabled account, rate limits and non-allowlisted username.
- API tests for session creation/destruction and authorization.
- Socket.IO integration tests with two authenticated clients.
- Tests for hidden actions, duplicate submissions, reconnect and stale round versions.
- Build and type checks for each workspace.
- Manual test on at least one phone and one laptop before release.

## 12. Deployment

Recommended first deployment:

- One Render Node web service serves the built frontend, API and Socket.IO from one origin.
- Supabase hosts PostgreSQL.
- Use environment variables for database URL and session secret.
- Run migrations as a controlled deployment step.
- Provision the two accounts through a private script; never commit passwords.
- Enforce HTTPS in production.
- Configure health checks and structured error logging without secrets.

Do not put server database credentials in Vite variables or browser bundles. Only variables explicitly intended to be public may use a `VITE_` prefix.

## 13. Environment configuration

The web dev server runs on port 5273 (DECISIONS D-020). Create `.env.example` with placeholder names only, such as:

```dotenv
NODE_ENV=development
PORT=3000
DATABASE_URL=
SESSION_SECRET=
APP_ORIGIN=http://localhost:5273
```

Do not put real values in this file. Add `.env`, `.env.*` (except `.env.example`) and local secret files to `.gitignore`.

## 14. Operational simplicity

Do not add Redis, Kubernetes, microservices, a message broker, distributed locks or a separate auth provider for v1. The game has two players. Keep the architecture small, but preserve the boundaries that matter: secure sessions, server-authoritative combat, typed network messages, transactional persistence and isolated game rules.

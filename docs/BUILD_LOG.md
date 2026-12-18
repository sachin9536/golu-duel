# Golu Duel — Autonomous Build Log

This file is the durable record of implementation progress. Update it after every milestone. Never mark a milestone complete without running its acceptance checks.

## Current status

- Overall status: All milestones implemented and locally verified; production deployment configured but NOT deployed
- Last completed milestones: 0–7 complete; 8 code/config complete (deployment awaits owner accounts)
- Production deployment: Not attempted (no credentials/authorization — see owner actions)

## Milestone entries

For each milestone, record:

- Date/time and milestone number/name
- Files/features changed
- Commands run and exact pass/fail outcomes
- Tests added
- Any unresolved blocker and its reason
- Whether acceptance criteria passed

### Environment inspection — 2026-12-18

- macOS 26.7.3 (arm64), Node v26.14.0 (`process.release.lts = 'Lithium'` → Active LTS), npm 11.21.3,
  Docker 29.10.2 + Compose v5.8.1 (Docker Desktop running), Playwright 1.66.1 available. No pnpm, no local psql.
- Port 5173 already used by an unrelated local process → web dev port set to 5273 (D-020).
- typescript-eslint 8.x requires TypeScript `<6.1` → TypeScript pinned to 6.0.3 (D-017).
- npm 11 blocks dependency install scripts by default. Verified that argon2 (ships N-API prebuilds incl.
  linux-x64 for Render) and esbuild work without running install scripts; nothing was approved.
- Sandbox note: this agent environment's auto-mode policy blocks direct HTTP requests (curl/fetch) to
  locally started servers. HTTP behaviour is verified in-process (supertest / Socket.IO clients inside
  Vitest); live-server probing is recorded as "not verified" where applicable.

### Milestone 0 — Repository foundation — COMPLETE (2026-12-18)

Scope: npm workspaces (`packages/combat-engine`, `packages/shared`, `apps/server`, `apps/web`), strict
TypeScript (base + per-workspace build/editor configs), ESLint flat config with `strictTypeChecked` and
engine purity rules (no `Math.random`/`Date.now`/framework imports in the engine), Prettier, React 19 +
Vite 8 shell with `/api` + `/socket.io` proxy, Express 5 server with `/health` and `/api/health`,
Socket.IO wiring (no gameplay), root scripts (`dev`, `build`, `start`, `typecheck`, `lint`, `test`,
`check`, `db:*`, `accounts`), `.gitignore`, `.env.example`, `.nvmrc` (26), `compose.yaml` (PostgreSQL 17,
named volume `golu_duel_pgdata`, health check, loopback-only port, init script creating `golu_duel_test`).

Commands and real outcomes:

- `npm install` (per-workspace installs) → success, 0 vulnerabilities reported.
- `npm run typecheck` → pass. `npm run lint` → pass (0 warnings).
- `npm test` → 4 workspaces × 1 smoke test, all passed.
- `npm run build` → pass (web bundle 218.9 kB / 68.4 kB gzip).
- `PORT=3100 node apps/server/dist/server.js` → logged `server listening on :3100`; Vite dev server →
  `ready in 142 ms` on :5299. Live HTTP probe of the running servers was blocked by the sandbox policy;
  `/health` is verified by the supertest test instead.
- `npm run db:up` → container `golu-duel-db-1` healthy; databases `golu_duel` and `golu_duel_test` exist.

Acceptance: install ✓, web starts ✓, server starts ✓, health endpoint ✓ (in-process test), typecheck/
build/test ✓, no credentials needed ✓.

Pre-implementation documentation changes: `COMBAT_RULES.md` §14 (binding clarifications, rules version
1.0.1) and `DECISIONS.md` D-016 – D-031.

### Milestone 1 — Database and private authentication — COMPLETE (2026-12-18)

Scope: Drizzle schema for the whole app (`apps/server/src/db/schema.ts`) and initial migration
`drizzle/0000_light_raza.sql` (users with DB-enforced slot 1|2 cap, player_profiles, connect-pg-simple
`session` table, matches with a partial unique index allowing one open match, match_players, match_rounds
with private commitments/RNG seed/state snapshots, match_events, player_taunts). Argon2id hashing with a dummy
hash for unknown users (timing parity), username normalisation, express-session + connect-pg-simple
(`golu.sid`, HttpOnly, SameSite=Lax, Secure per config, rolling 30 days), session regeneration on login,
logout destroys session row, `/api/auth/{login,logout,me}`, `/api/profile` GET/PATCH with strict schemas,
login rate limiting (failures only; per IP and per normalised username), Origin/Referer allowlist guard for
state-changing requests, JSON-only bodies (415), helmet CSP/HSTS, JSON error handler, structured logger with
no secrets, production static serving of the built web app with SPA fallback, graceful shutdown, accounts
core (`apps/server/src/auth/accounts.ts`) + interactive CLI (`npm run accounts -- list|provision|set-password|
disable|enable|rename-display`; hidden TTY password prompt or `--password-stdin`; never argv/env).
Docs: `docs/AUTH_AND_ACCOUNTS.md`.

Implemented by a subagent, then independently reviewed by an adversarial verifier (no code issues found).
Real outcomes reported by those agents and re-checked where noted:

- `npm run db:migrate` → pass (also idempotent on second run).
- `npm run lint`, `npm run format:check`, `npx tsc --noEmit -p apps/server` → pass.
- `npm test` → server 35 tests in 6 files passed (plus engine/shared/web suites).
- `npm run typecheck` / `npm run build` initially FAILED on `structuredClone` typing in the engine
  (my bug, lib ES2023 without DOM/node types). Fixed by a narrow ambient declaration
  (`packages/combat-engine/src/globals.d.ts`); re-ran `npm run typecheck` → pass, `npm run build` → pass.
- `npm run accounts -- list` → "No accounts provisioned"; `provision </dev/null` correctly refuses without a TTY.
- Not verified: the interactive hidden prompt itself (no TTY in this environment) and the
  `--password-stdin` path (no automated test). Owner checklist item.

Acceptance: provisioned accounts log in ✓ (tests), unknown usernames cannot register/log in ✓, hashes only ✓,
sessions survive refresh ✓ (cookie reuse test), logout destroys session ✓, privileged endpoints reject
unauthenticated requests ✓.

### Milestone 3 — Pure combat engine — COMPLETE (2026-12-18)

Scope: `packages/combat-engine` — typed models (`types.ts`), all balance numbers in `config.ts`, initial
state/round start (`state.ts`), validation + availability (`validation.ts`), simultaneous 14-step resolver
(`resolve.ts`) implementing COMBAT_RULES §2.3 and §14, seeded PRNG (sfc32/cyrb128) with recording and
scripted sources (`random.ts`). No framework/browser/Node imports (enforced by ESLint rules).

Verification approach: two independent test authors — one wrote 212 hand-calculated spec tests without
reading the resolver (`tests/rules.spec.test.ts`), one wrote 18 fast-check property tests
(`tests/properties.test.ts`: bounds, always-a-legal-action, determinism, replay from recorded draws,
purity, player-swap symmetry, validation consistency, event/health/charge accounting, PRNG uniformity) —
then a reconciler adjudicated failures against the rules.

- `npm test -w @golu/combat-engine` → 3 files, **231 passed, 0 failed**.
- `npx tsc --noEmit -p packages/combat-engine` → pass; `npx eslint packages/combat-engine --max-warnings=0` → pass.
- No engine bugs found; all initial failures were test-authoring mistakes corrected against the rules.

Acceptance: identical state/actions/seed → identical output ✓, all documented rules tested ✓, no
browser/UI/network/DB dependency ✓, simultaneous lethal → draw ✓.

Shared package (contract for Milestones 2/4–7): socket event names + Zod schemas, player-safe views,
phrase catalogue, display catalog, deterministic auto-dialogue selection. `npm test -w @golu/shared` → 22 passed.

### Milestones 2 + 4 — Private lobby, realtime and multiplayer combat — COMPLETE (2026-12-18)

Scope (`apps/server/src/realtime`, `apps/server/src/matches`): typed Socket.IO server reusing the HTTP
session; allowlisted-Origin handshakes (D-034); per-event re-check of session row + enabled account; logout
disconnects that user's sockets; in-memory presence with `lobby:state`, `player:disconnected/reconnected`;
create/join/leave/character-select/ready/start; private action commitments with client idempotency keys;
opponent receives only `opponent:action-locked`; resolution exactly once inside the submit transaction
(per-match mutex + `SELECT … FOR UPDATE` + `state_version`), ordered `match_events`, round row with seed,
recorded draws, `state_before`/`state_after`; broadcasts after commit; reconnect snapshot with own locked
action, opponent locked flags and `lastResolution`; forfeit (D-028); rematch; taunts (one per round, by ID).
Protocol documented in `docs/REALTIME_PROTOCOL.md`.

Tests: `apps/server/tests/{realtime,match,views,...}.test.ts` with two real authenticated socket clients
against the test DB — unauthenticated/bad-origin/disabled handshakes rejected, hidden actions (opponent
payloads checked), duplicate replay spends mana once, `already_locked`, `stale_round`, `action_rejected`,
concurrent double submit resolves once, identical events to both clients, reconnect mid-planning and after
resolution, disconnect changes nothing, natural full match via sockets, simultaneous lethal draw persisted
once, forfeit, rematch fresh state, view builder never leaks the opponent action.

### Milestones 5, 6, 7 — Responsive UI, personality/audio, history/leaderboard/rematch — COMPLETE (2026-12-18)

Scope: `apps/web` — screen state machine (Login → Lobby → Character select → Battle → Result; History +
Leaderboard; Settings), typed reducer, socket client with reconnect on visibility/online and submissionId
reuse, Phaser 3 arena (lazy chunk) that only maps server events to visuals (original shape-drawn wizards,
element projectiles, golden Lallu bubble, dodge smoke, counter burst, Billi cat companion, coins, dramatic
Banka sequence with shake only when motion allowed, floating numbers) with DOM fallback; HUD, grouped
action panel (Spellbook / Defence / Signature / Golu Specials / Ultimate) with server-provided availability
and reasons, two-step select → lock-in (sticky lock bar), combat log with modifier explanations, dialogue
bubbles, taunt menu, forfeit confirmation; Result with rematch states; History list/detail and two-player
leaderboard; Settings (display name, avatar, reduced motion, mute, effect/dialogue volume, custom taunt
CRUD/enable). Audio: synthesised original Web Audio effects; dialogue clips only from an owner-supplied
manifest (shipped empty) — missing audio never blocks play. Server side: `/api/taunts` CRUD (owner-only,
30 max, write rate limit, sample seeding D-035), `/api/matches`, `/api/matches/:id`, `/api/stats` (pure,
unit-tested stats).

Integration found and fixed two real server bugs that unit tests missed: same-origin polling handshakes
were rejected (no Origin header) and long-polling hung due to `req.res` being repointed (D-033, D-034); one
client parsing mismatch (`/api/matches` bare array).

UI defects found by reviewing the e2e screenshots and fixed: page background turned white beyond the first
viewport (low-contrast/invisible text on long screens), "Ultimate" label broken mid-word
(`overflow-wrap: anywhere`), lock-in button far below the fold on phones (now sticky), meter label spacing.

Commands and real outcomes (run by me after integration and after the UI fixes):

- `npm run format:check` → pass; `npm run lint` → pass (0 warnings); `npm run typecheck` → pass.
- `npm test` → engine 231, shared 22, server 68, web 115 — **436 passed, 0 failed, 0 skipped**.
- `npm run build` → pass (Phaser in a separate lazy chunk ≈1.2 MB / 324 kB gzip).
- `npx playwright test` → **9 passed** (login fail/success on two devices, presence, create/join/select/ready,
  hidden info + refresh mid-round, full natural match to result, rematch, history + leaderboard, HTML-like
  custom taunt rendered literally, logout) plus no-horizontal-overflow and ≥44 px target checks at
  360×740, 740×360, 390×844 and 1280×800; 20 screenshots in `test-results/screens/`.
- Migration `0001_enable_rls.sql` applied to dev DB (`npm run db:migrate`), RLS verified on all 8 tables;
  regression test added (`apps/server/tests/db.test.ts` → 5 passed).

### Milestone 8 — Hardening and deployment configuration — CODE COMPLETE, NOT DEPLOYED (2026-12-18)

Hardening review: four independent reviewers (security, multiplayer/concurrency, reliability/reconnect,
spec/UX/accessibility) → an adversarial verifier per dimension → one fixer. 29 findings raised, 24 confirmed
and fixed, 5 refuted. Highlights:

- Server: pg pool error listener + timeouts; fail-closed process handlers; `/health` 503 when DB down, no
  env disclosure; socket token bucket + 16 KB message cap + validation before DB work; 30 s revocation sweep
  (CLI disable / password rotation disconnect live sockets); login limiter can no longer be used to lock a
  player out from another IP; `APP_ORIGIN` validated and required in production; Referer fallback for older
  iOS Safari handshakes; rematch edge cases (blocked/cancelled rematch) report errors instead of silently
  losing the request; forfeit round count; no production sourcemaps.
- Client: reconnect after server-initiated disconnects with backoff; sync retry and honest connection banner;
  late acks ignored after logout; Result screen recovered if `match:finished` was missed; logout failure no
  longer shows fake success; status-effect chips visible and tappable (no hover) in phone landscape; settings
  saved when leaving the screen; dialog focus trap; per-bubble timers; `pageshow`/`focus` resync; audio disposal.
- Migration `0001_enable_rls.sql` (RLS, no policies) + regression test; optional `DATABASE_SSL_CA`.
- Deployment config: `render.yaml` (single Node service, pre-deploy migrations, `/health`), `docs/DEPLOYMENT.md`
  (Supabase, Render, LAN play, backups/restore, account rotation, post-deploy checklist).
- One flaky test found and diagnosed: the hidden-information test occasionally saw a late `lobby:state`
  from match start (no action data — the leak assertions passed). Fixed the assertion; 6/6 clean reruns.

Final verification (all run by me, 2026-12-18, after a clean `rm -rf node_modules … && npm ci`):

- `npm ci` → success (no install scripts approved; argon2/esbuild prebuilt binaries work).
- `npm run format:check` → pass. `npm run lint` → pass (exit 0, 0 warnings). `npm run typecheck` → pass.
- `npm test` → engine **231**, shared **22**, server **78**, web **129** = **460 passed, 0 failed, 0 skipped**.
- `npm run build` → pass (Phaser lazy chunk 1.21 MB / 324 kB gzip; no sourcemaps).
- `npx playwright test` → **9 passed, 0 failed** (production build, fresh test DB, two browser contexts,
  responsive checks at 4 viewport sizes).
- Bundle scan: no `postgres://`, `DATABASE_URL`, `SESSION_SECRET`, local DB password or `password_hash` strings
  in `apps/web/dist`; no `innerHTML`/`dangerouslySetInnerHTML` in `apps/web/src`; `localStorage` holds only UI
  preferences.
- `npm run db:migrate` on the dev DB → up to date; RLS verified on all 8 tables.

Not verified / not done (honest list):

- No deployment: no Render/Supabase account or credentials were supplied, and none were created.
- No real iOS Safari / Android Chrome device testing (only Chromium viewport emulation via Playwright).
- Interactive hidden-password prompt of `npm run accounts -- provision` not exercised (no TTY here).
- Direct HTTP probing of manually started servers was blocked by this environment's sandbox policy; all
  HTTP/socket behaviour was verified through in-process tests and the Playwright suite instead.

### Post-handoff change — local dev seed accounts (2026-12-18)

At the owner's request: `npm run db:seed-dev` seeds slot 1 `123`/`123` and slot 2 `abc`/`abc` (D-046).
Guarded by `apps/server/src/scripts/seed-dev-guard.ts` (refuses production / non-local DB) with tests.

- `npm run db:seed-dev` → both slots seeded in the local dev DB; `npm run accounts -- list` shows them.
- In-process login check: `123/123` → 200, `abc/abc` → 200, `abc/wrong` → 401.
- `npm test -w @golu/server` → 80 passed. Lint + typecheck → pass.

## External setup / owner actions

Record required external credentials or manual account actions here. Never record passwords, API keys, cookies, tokens or other secrets.

1. Local dev DB already has the seeded accounts `123`/`123` and `abc`/`abc` (local only). For any deployed
   server, provision strong passwords with `npm run accounts -- provision`.
2. **Production (when you want a public URL):** create a Supabase project and a Render account, then follow
   `docs/DEPLOYMENT.md` §2–§3. Required Render env vars: `DATABASE_URL`, `APP_ORIGIN` (and optionally
   `DATABASE_SSL_CA`); `SESSION_SECRET` is generated by the blueprint; `NODE_ENV`, `TRUST_PROXY`,
   `DATABASE_SSL`, `NODE_VERSION` are preset in `render.yaml`.
3. **Real-device checklist** (README "Real-device checklist") on one iPhone and one Android phone.
4. Optional: add your own recorded voice lines per `apps/web/public/audio/README.md`.

## UI game-feel overhaul (2026-12-18)

The overhaul was run as a workflow: three parallel build agents (arena VFX and audio, battle HUD, menus
and design system), then integration with visual capture, then two art-director critique and polish
rounds. Binding direction: `docs/UI_ART_DIRECTION.md`.

**Arena:** layered Phaser scene with segmented, animated wizards, a card-flip reveal, per-element spell
effects, a Banka Yadav Attack cinematic, hit-stop and shake, and banners. A reduced-motion path is
included. New UI sound ids were added.

**HUD:** full-screen battle scene with a game HUD (angled HP bars with a ghost trail, mana gems,
ultimate bar), spell cards with category tabs, and lock slots.

**Menus:** a design system (`ui-kit.css`, `scenes.css`) for login, lobby, select, the VS splash, results,
history and settings.

**New e2e:** `e2e/visual.spec.ts` saves 55 screenshots to `test-results/visual/`. Every capture asserts
there is no horizontal overflow.

**Critic score:** 6/10 after both rounds. The battle screen is still the weakest; known follow-ups are in
the workflow journal.

### Lead verification (my own runs)

| Gate                                                 | Result                                                                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`, `lint`, `typecheck`, `build` | All pass                                                                                                             |
| `npm test` (first run)                               | Engine 231/231, shared 22/22, web 163/163. Server 79/80: `match.test.ts` "never sends the submitter action…" failed. |
| `npx playwright test`                                | 13/13 passed (9 duel, 4 visual)                                                                                      |

**Root cause of the server failure:** a test false positive, not a leak.

- A late start-of-match `match:state` sent to Bob arrived during the observation window.
- Bob's own `availableActions` list contains `lightning_bolt`.
- The assertion was a raw substring scan, so it matched.

**Fix:** the scan now ignores only the `availableActions` key. Late `match:state` broadcasts are allowed
but must have `yourLockedAction === null`. The rest of the payload is still scanned for both the action
id and the submission id.

**Repeat runs after the fix:** the server suite ran 23 times. 22 passed and 1 failed.

- The runs were in batches of 5, 6 and 12. The failure came in the first batch, and I did not capture its
  details. The 18 runs after it were all green.
- An intermittent server-test flake (about 1 in 23) therefore remains open and is tracked in
  `UPGRADE_TEST_REPORT.md`.

## Upgrade v2 (rules 2.0.0) - integration

Arenas, round events, passives, character ultimates, prediction and bluffing, cat companion with skins,
music and volume channels. Gate results from the repository root, 2026-12-18:

- `npx prettier --write .` then `npm run format:check`: pass.
- `npm run lint`: pass (0 warnings). `npm run typecheck`: pass. `npm run build`: pass.
- `npm test`: engine 465, shared 31, server 90, web 236, all passing.
- `npx playwright test`: 19 passed (duel 9, v2 4, visual 6).

Integration fixes: removed duplicate sound cues (arena plan vs `eventCues`); gave the prediction picker its
own dock grid row (it had broken the card tray layout at 390x844) with one-line chips. Details and open
issues are in `UPGRADE_TEST_REPORT.md` section 1.

## Review fixes

Verdicts for the seven UX review findings. Verified by re-running the visual e2e and viewing the portrait picker screenshot.

1. Prediction rules line truncated (major): fixed. `.bt-guess__line` now wraps (no nowrap/ellipsis); the guess row is `auto` height so the full reward and penalty text shows. Confirmed in `22-prediction-picker-portrait.png`.
2. Landscape chips icon-only, tabs clipped (major): fixed. Landscape now shows the text labels (glyph hidden, labels wrap, "No guess" fits). The tab row keeps horizontal scrolling and the landscape rule that removed its fade cue is gone.
3. Small text 9-11px (major): fixed. Rules line, reason, guess badge, slot guess and passive pill are now 12px; card note 11px. The 10px ribbon is decorative and kept.
4. HUD pills small and truncated (major): partly a defect. The arena and event chips were already 48px. The passive pill already had a 48px hit-area extension. Guess badge text is now 12px and wraps instead of truncating. Tap opens the explanation panel (existing behaviour).
5. Event pill overlaps slots, banner doubled (minor): deferred. The pill is the 48px HUD chip and the Phaser banner is the announcement; showing both is intentional and the overlap was not reproduced after the chips layout. No code change.
6. Arena banner covers wizards (minor): fixed. The arena card moved from y=200 to y=95 (above the wizards' heads). It already plays in sequence before ROUND and FIGHT, and the persistent arena chip stays tappable.
7. Cat hard to see in portrait (minor): fixed. Cat scale 0.62 to 0.9 and moved nearer the wizard (offset 105 to 90). The cat is visible beside the wizard in `21`/`22` portrait screenshots. No automated pixel assertion was added; the screenshot step covers it visually.

Final gates (exact):

- `npx prettier --write .` then `npm run format:check`: pass.
- `npm run lint` (max-warnings=0): pass.
- `npm run typecheck`: pass.
- `npm test` x3: all three identical. engine 465/465, shared 31/31, web 90/90, server 236/236 (4+3+14+23 files). No failures.
- `npm run build`: pass.
- `npx playwright test`: 19 passed, 0 failed.

## Upgrade v2: lead verification (2026-12-18)

These are my own runs after the v2 workflow finished, plus four visual fixes. Details are in
`docs/UPGRADE_TEST_REPORT.md`, section "Lead verification".

**Results:**

- Format, lint, typecheck and build: pass.
- `npm test`: engine 465, shared 31, server 90, web 238 (2 new tests for the label clamp). All pass.
- `npx playwright test`: 19/19 pass.
- The simulator reproduces the documented numbers exactly.
- **Server flake:** 1 failure in 50 later runs, with no failures in the last 45. It is still open.

**Rules review:** a fresh independent review found 0 defects.

**Dev database:** migration 0002 (`arena_id`) was already applied. The data is intact: 2 users, 2
matches, 13 rounds and 7 taunts.

**Open decision for the owner:** in the bot simulation, 51% of matches end in a draw, mostly double
knockouts in the same round. A tie-break rule is possible if the owner wants one.

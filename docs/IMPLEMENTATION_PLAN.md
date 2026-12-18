# Golu Duel — Implementation Plan

**Approach:** Build a tested vertical slice in stages. Do not generate the entire game in one pass.

## Milestone 0 — Repository foundation

**Status: ✅ Complete (2026-12-18).** Verified: install, typecheck, lint, tests, build, server + web start.

**Goal:** A clean, buildable monorepo with a web shell and a running server.

Tasks:

- Confirm and pin a supported Node.js LTS version.
- Initialize npm workspaces.
- Create `apps/web`, `apps/server`, `packages/shared` and `packages/combat-engine`.
- Configure strict TypeScript, formatting and linting.
- Add React/Vite web shell.
- Add Express server with `/health` endpoint.
- Add Socket.IO server wiring but no gameplay events yet.
- Add Vite development proxy for API and Socket.IO.
- Add root dev, build, typecheck, lint and test scripts.
- Add `.gitignore` and `.env.example`.

Acceptance:

- `npm install` completes.
- The web app starts locally.
- The server starts locally.
- The health endpoint returns a success response.
- Typecheck/build/test scripts run and pass.
- No credentials are required for this milestone.

## Milestone 1 — Database and private authentication

**Status: ✅ Complete (2026-12-18).** Local PostgreSQL path verified; the Supabase project itself is an owner action (see `docs/DEPLOYMENT.md`).

**Goal:** Only the two provisioned accounts can sign in.

Tasks:

- Create Supabase PostgreSQL project outside the codebase.
- Add Drizzle schema and migrations.
- Add users and server-side session tables/store.
- Implement Argon2id password verification.
- Implement private account provisioning/rotation script.
- Implement username/password login and logout.
- Add rate limiting, secure cookies, session rotation and authorization middleware.
- Add tests for allowlist and authentication behavior.

Acceptance:

- Both provisioned accounts can log in.
- Unknown usernames cannot register or log in.
- Passwords are stored only as hashes.
- Sessions survive page refresh.
- Logout destroys the session.
- Privileged endpoints reject unauthenticated requests.

## Milestone 2 — Private lobby and realtime connection

**Status: ✅ Complete (2026-12-18).** Verified by Socket.IO integration tests and Playwright with two browser contexts.

**Goal:** Two authenticated browsers can see each other in the same private lobby.

Tasks:

- Authenticate Socket.IO handshakes from the HTTP session.
- Build lobby state and player presence.
- Implement create/join private match flow.
- Implement character selection and ready state.
- Add reconnect and disconnect notifications.
- Do not yet implement full combat.

Acceptance:

- Two separate browsers using the two accounts can join one match.
- A third or unauthenticated client is rejected.
- Presence updates are synchronized.
- Refresh/reconnect restores the correct lobby/match context.

## Milestone 3 — Pure combat-engine prototype

**Status: ✅ Complete (2026-12-18).** 231 engine tests (spec-derived + property-based).

**Goal:** Prove the game rules without UI or network complexity.

Tasks:

- Add typed player/match/action/status models.
- Add shared spell configuration.
- Add six character passives and signature actions.
- Add action validation and cooldown handling.
- Add simultaneous round resolver.
- Add shields, dodge, counterspell, status effects and elemental rules.
- Add Banka Yadav Attack and other personal abilities from the combat rules.
- Inject deterministic randomness for Billi outcomes.
- Add comprehensive unit tests.

Acceptance:

- Identical state, actions and random seed always produce identical output.
- All documented rules have tests.
- No browser, UI, network or database dependency exists in the engine package.
- Simultaneous lethal attacks resolve as a draw.

## Milestone 4 — Wire multiplayer combat

**Status: ✅ Complete (2026-12-18).** Exactly-once resolution, hidden lock-in, reconnect verified by integration + e2e tests.

**Goal:** Two players can finish a basic match from separate devices.

Tasks:

- Add private action commitments.
- Keep selections hidden until both are locked.
- Reject stale, duplicate, unaffordable or unavailable actions.
- Resolve each round exactly once on the server.
- Persist round state and ordered combat events transactionally.
- Send safe public snapshots and each player's own private state.
- Implement reconnect during planning and after resolution.

Acceptance:

- Opponent action remains hidden until both actions are locked.
- Both clients receive the same resolved state/event sequence.
- Duplicate submissions cannot spend mana twice or resolve a round twice.
- A refresh does not corrupt an active match.
- A complete match can be played with basic text/placeholder visuals.

## Milestone 5 — Responsive game interface

**Status: ✅ Complete (2026-12-18).** Automated responsive checks at 360×740, 740×360, 390×844, 1280×800. Real-device check pending (owner checklist).

**Goal:** The complete game is usable on phones and laptops.

Tasks:

- Implement login, lobby and character selection screens.
- Implement battle HUD: health, mana, shield, ultimate and status effects.
- Implement spellbook and Golu Specials panel.
- Implement action lock-in and waiting indicators.
- Integrate Phaser arena with React UI.
- Add adaptive portrait/landscape layouts and touch/mouse controls.
- Add keyboard shortcuts only as optional enhancements.
- Add reduced-motion behavior and safe-area spacing.

Acceptance:

- Every essential action works by touch and mouse.
- No required control depends on hover.
- No horizontal overflow on common mobile widths.
- Battle remains playable in portrait and landscape.
- Phaser only renders events; it never calculates combat outcomes.

## Milestone 6 — Personality, dialogue and audio

**Status: ✅ Complete (2026-12-18).** Audio uses synthesised original effects; recorded dialogue clips await owner-supplied files.

**Goal:** Make Golu Duel recognizably personal.

Tasks:

- Implement the nine phrases and gameplay effects in `PERSONALIZATION.md`.
- Implement event-driven dialogue bubbles and reactions.
- Implement the Billi summon and visual companion.
- Implement custom text-only taunts (CRUD, validation and rate limits).
- Add optional audio asset hooks and volume controls.
- Use supplied/original/licensed assets only.

Acceptance:

- All required phrases display correctly.
- Effects match the combat engine and are equal for both players.
- No text phrase can modify combat unless defined as an ability.
- Missing audio never breaks gameplay.
- Custom taunts are safely rendered and cannot inject HTML.

## Milestone 7 — Match history and leaderboard

**Status: ✅ Complete (2026-12-18).**

**Goal:** Results persist and the two players can compare their history.

Tasks:

- Persist match result and summary statistics.
- Build history list and match detail view.
- Calculate wins, losses, win rate, streak, damage and favourite character.
- Build a simple two-player leaderboard.
- Implement rematch request flow.

Acceptance:

- Each completed match is stored once.
- Refreshing or signing in on another device preserves history.
- Statistics agree with recorded match results.
- A rematch starts with fresh resources and no stale effects.

## Milestone 8 — Hardening and deployment

**Status: 🟡 Code/config complete, not deployed.** Hardening review done (24 confirmed findings fixed); Render + Supabase configuration and docs ready. Remaining: owner creates Render/Supabase accounts, deploys, provisions accounts, and runs the real-device checklist. Production acceptance criteria cannot be verified until then.

**Goal:** Deliver a reliable playable URL.

Tasks:

- Audit authentication, session and socket authorization.
- Test concurrency, reconnect, stale events and duplicate submissions.
- Test on real mobile and laptop browsers.
- Add loading/error/connection states.
- Configure Render single-origin deployment and Supabase production database.
- Configure environment variables and migrations.
- Provision both accounts securely.
- Verify HTTPS, cookies and Socket.IO in production.
- Document backup/recovery and account password rotation.

Acceptance:

- Both authorized players can play a complete match in production.
- Unauthorized users cannot register, join or alter matches.
- No secrets are present in the repository or browser bundle.
- Match history persists.
- Production reconnect behavior works.

## Autonomous working agreement for Claude Code

The owner has authorized the complete project to be implemented in one continuous autonomous run. Execute Milestones 0–8 in order without waiting for approval between them.

At every milestone boundary:

1. Record the milestone, scope and changed areas in `docs/BUILD_LOG.md`.
2. Implement the milestone while preserving prior working behavior.
3. Run the relevant unit/integration tests, typecheck, lint and production build.
4. Fix failures before moving on; do not silently waive acceptance criteria.
5. Mark the milestone complete only when its checks actually pass.
6. Continue directly to the next milestone. Do not ask the owner to say “continue”.

External setup is the only legitimate reason to leave a production step pending. Never fabricate Supabase, hosting, domain, email, or other credentials; never incur a purchase or publish to an account without authorization. Complete and verify the local PostgreSQL path, all application code, deployment configuration, migrations and setup documentation first. Record the exact credential or owner action still needed. Real-device tests must be labelled unperformed unless they were actually run.

If context or execution limits interrupt the work, leave `docs/BUILD_LOG.md` with the exact completed milestone, current state, failing commands and the next concrete task so a new Claude Code session can resume without redoing completed work.

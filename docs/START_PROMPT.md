# Claude Code Start Prompt — Golu Duel (Full Autonomous Build)

Open Claude Code in the **project root** (the folder containing `CLAUDE.md`) and paste the entire prompt below. The owner has explicitly authorized you to continue through every implementation milestone without waiting for approval after each one.

---

You are the lead engineer responsible for taking **Golu Duel** from this fresh VS Code folder to a complete, tested, locally playable private two-player browser game. The owner has explicitly said they do not have time to supervise each milestone and has authorized you to use the necessary available context/tokens to complete the full implementation. Do not stop after the initial scaffold. Do not ask for permission between milestones.

## 1. Read and understand the project first

1. Read `CLAUDE.md`, `README.md`, and every file in `docs/` completely.
2. Inspect the current repository, installed tools, operating system, Node.js/npm versions and available services before changing anything.
3. Treat `PRODUCT_SPEC.md`, `COMBAT_RULES.md`, `PERSONALIZATION.md`, `TECHNICAL_DESIGN.md` and `DECISIONS.md` as source-of-truth documents. Resolve any conflict explicitly and update the relevant documentation before implementing the affected behavior.
4. The folder may be empty apart from these documents. Preserve any useful files already present; do not blindly overwrite work.
5. Create `docs/BUILD_LOG.md` if it does not exist. Use it as the durable progress record for this run.

## 2. Main objective

Implement **all milestones 0–8** in `docs/IMPLEMENTATION_PLAN.md`, sequentially, in this run. Deliver a complete local application that the two authorized players can run and play from separate devices on the same network or through a deployed URL once the owner supplies external credentials.

Do not turn this into a public game. It is strictly for two pre-provisioned accounts. There must be no public signup, public matchmaking, AI opponents, monetization, ads, payment systems or unrelated features.

## 3. Execution protocol — continue without approval

For each milestone:

1. Write a short entry in `docs/BUILD_LOG.md` describing scope and planned changes.
2. Implement the milestone fully enough to satisfy its acceptance criteria.
3. Add/update automated tests for normal behavior, edge cases, security and failure handling.
4. Run relevant tests, typecheck, lint and production build. Fix failures caused by your work.
5. Record exact commands and real outcomes in `docs/BUILD_LOG.md`.
6. Mark the milestone complete only when verified, then immediately continue to the next milestone.

Do not pause to ask “Should I continue?”, do not wait for milestone-by-milestone review, and do not stop after producing a plan. Use reasonable engineering judgement for small unspecified details and record consequential decisions in `docs/DECISIONS.md`.

If a command fails, diagnose and fix it. Do not repeatedly run an unchanged failing command. If a tool, service or credential is unavailable, finish all independent work and implement a clear documented configuration path; do not pretend the blocked step succeeded.

## 4. External services and credentials

The owner has not supplied third-party credentials in this prompt. Therefore:

- Build and verify a fully persistent local PostgreSQL development setup, preferably with Docker Compose and a named volume, as specified in `TECHNICAL_DESIGN.md`.
- Keep production database support compatible with Supabase PostgreSQL using environment variables and checked-in migrations.
- Build production hosting configuration and deployment documentation for the selected host.
- Do not create accounts, accept paid services, purchase domains, expose ports publicly, or deploy to an account without required owner credentials and explicit authorization.
- Never invent or hardcode secrets. Never put server secrets in `VITE_*` variables or client bundles.
- Provide a secure account-provisioning command/script for exactly two accounts. Do not add a public account-creation endpoint. Do not choose or print permanent passwords into source files, logs or documentation. If account provisioning needs interactive secrets, provide a safe interactive CLI and document its exact command.
- If Docker is unavailable, still implement the PostgreSQL configuration and tests, then document the exact installation/start commands. Do not silently replace persistent storage with in-memory state or SQLite.

At the end, distinguish clearly between **implemented and locally verified**, **configured but awaiting credentials**, and **not verified**.

## 5. Required engineering standards

- Use the documented TypeScript monorepo architecture and a supported Node.js LTS version. Confirm the actual runtime and pin a supported LTS release; do not blindly pick the newest non-LTS release.
- Use strict TypeScript. Avoid `any`, unsafe casts and broad lint suppressions.
- Keep the combat engine pure TypeScript and independent of React, Phaser, networking and persistence.
- Make the server authoritative for accounts, lobby state, actions, resources, damage, random outcomes, match results and persistence.
- Validate every HTTP and Socket.IO payload at the server boundary.
- Make action submission and round resolution idempotent; reject stale, duplicate, unaffordable and invalid actions.
- Never reveal an opponent's selected action until both players have locked in.
- Use deterministic/injectable randomness in combat resolution and persist enough information to audit/replay random outcomes.
- Support reconnect after refresh, network interruption and mobile browser backgrounding.
- Do not store auth tokens in localStorage. Use secure server-side sessions and appropriate cookie/CSRF/origin protections.
- Keep database credentials and session secrets server-side only.
- Keep personal phrases as typed/configurable content, not scattered hardcoded strings. Sanitize user-editable taunts and render them as text, never raw HTML.
- Phaser renders server-resolved events only; it must not calculate game rules.
- Use original CSS/SVG/canvas placeholder art or assets with clear licenses. Do not scrape or copy commercial game art/audio.
- Respect mobile safe areas, reduced-motion preferences and accessible touch targets. Essential controls must work with touch and mouse, without hover.
- Do not overengineer: no Redis, microservices, Kubernetes, general-purpose plugin architecture, analytics or unnecessary dependencies for this two-player MVP.

## 6. Game-design safeguards

Follow `COMBAT_RULES.md` exactly unless you discover a genuine contradiction. Any balance tuning must preserve fairness and be documented with tests. Both accounts have equal access to every character and personal ability. The phrase “Banka Yadav Attack” is fictional game content supplied by the owner; do not make real-world claims about anyone with that name.

The game has one primary action per player per simultaneous round. Defensive, dodge, counter and personalized combat effects must fit within the defined action/effect model; do not accidentally allow extra turns or stack duplicate actions. Enforce max health, max mana, shields, cooldowns, ultimate charge and status duration at the engine boundary. A simultaneous lethal outcome is a draw as specified.

## 7. Finish every milestone

Complete the milestones in the plan, including:

- Repository foundation and developer scripts.
- Database schema/migrations and secure two-account authentication.
- Private realtime lobby, presence, character selection and reconnect.
- Pure combat engine with comprehensive deterministic tests.
- Server-authoritative simultaneous multiplayer combat and persistence.
- Responsive React UI and Phaser battle presentation.
- All personalized phrases, abilities, reactions, billi companion presentation and audio controls (audio must gracefully fall back when no licensed/original audio files are supplied).
- Match history, statistics, two-player leaderboard and rematch.
- Security/reliability hardening, production build, deployment configuration and documentation.

Do not replace a required feature with a dead button, fake success message, hardcoded demo state or TODO. If a genuinely external requirement cannot be completed (for example, creating a Supabase project without credentials), implement the integration and local equivalent, explain exactly what remains and why.

## 8. Quality assurance before declaring completion

Run and report, as applicable:

- clean dependency installation;
- database startup and migration from an empty database;
- authentication tests, including rejection of unknown accounts and session behavior;
- API and Socket.IO integration tests;
- combat-engine unit/property tests covering every character, action, status, combo and edge case;
- duplicate/stale action and simultaneous-lethal tests;
- reconnect and persistence tests;
- lint, typecheck and full production build;
- browser end-to-end tests for login, lobby, character selection, a complete match, result, history and rematch;
- responsive checks at phone and desktop viewport sizes.

Do not claim real iOS Safari/Android Chrome testing unless performed on actual devices. Include a concise real-device checklist for the owner where those checks cannot be automated.

## 9. Required final handoff

When all work that can be done in this environment is complete, update `README.md`, `docs/BUILD_LOG.md`, `docs/IMPLEMENTATION_PLAN.md` and relevant technical docs. Then provide a compact but complete handoff containing:

1. What is implemented and where the main code lives.
2. Exact commands to install, start the local database, migrate, provision the two accounts, run the app and run all checks.
3. Exact test/build results (passed, failed, skipped; never fabricate).
4. Any remaining production secrets/accounts/owner actions, with exact environment variable names but without asking for secrets to be pasted into chat.
5. Whether deployment actually happened. If not, say it is configured but not deployed and explain the credential/authorization blocker.
6. Any known limitations and the real-device test checklist.

Now begin by inspecting the repository and reading the documents. Then implement Milestone 0 and continue all the way through Milestone 8 without waiting for further approval. Your priority is a reliable, secure and genuinely playable game—not merely a large amount of generated code.

---

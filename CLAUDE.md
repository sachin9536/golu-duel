# Instructions for Claude Code — Golu Duel

## 1. Read before coding

Before making changes, read these files in full:

1. `README.md`
2. `docs/PRODUCT_SPEC.md`
3. `docs/COMBAT_RULES.md`
4. `docs/PERSONALIZATION.md`
5. `docs/TECHNICAL_DESIGN.md`
6. `docs/IMPLEMENTATION_PLAN.md`
7. `docs/DECISIONS.md`

Use them as the current product and engineering specification. `COMBAT_RULES.md` is the authority for game mechanics; `TECHNICAL_DESIGN.md` is the authority for architecture and security. If two documents conflict, do not silently invent a third rule: identify the conflict, recommend a resolution, and update the documents before implementing the affected feature.

## 2. Product constraints

- The game is named **Golu Duel**.
- It is a private game for exactly two pre-provisioned people.
- Do not add public signup, public matchmaking, public profiles, chat rooms, monetization, or unrelated social features.
- Both players have equal access to the same personalized abilities and taunts. Do not introduce gender-based advantages or hidden player-specific combat bonuses.
- The game must work in current mobile and desktop browsers. Touch and mouse input are first-class requirements; keyboard shortcuts are optional enhancements.
- The battle UI must remain usable in both portrait and landscape phone orientations. Landscape may be recommended, but do not hard-block portrait play.
- Keep personal phrases editable as data/configuration. Do not scatter them as hardcoded strings across components and combat code.

## 3. Engineering principles

- Build from a fresh repository in small, reviewable milestones.
- Prefer a simple, maintainable implementation over speculative abstraction.
- Use TypeScript strict mode. Avoid `any`; explain and isolate unavoidable exceptions.
- Keep the combat engine pure and independent of React, Phaser, Express, Socket.IO and the database.
- The backend is authoritative. The browser may request an action and render events; it must never calculate or submit authoritative damage, health, mana, cooldown or win/loss values.
- Validate all network input at the server boundary (for example with Zod).
- Use stable IDs for characters, abilities, actions and dialogue triggers. Do not use display text as an identifier.
- Keep balance values in typed configuration/data, not scattered magic numbers.
- Use deterministic/injectable randomness in the combat engine. Never call `Math.random()` inside core combat resolution.
- Persist enough match/round state to recover after a page refresh or temporary disconnect.
- Make action submission idempotent and reject duplicate or stale submissions.
- Keep server logs useful but never log passwords, session secrets, cookies or full authentication tokens.
- Do not expose database credentials or privileged keys in browser code.

## 4. User experience and accessibility

- Design responsive layouts from small phone widths upward.
- Use large touch targets (aim for at least 48 CSS pixels), visible focus states and readable text.
- Never rely on hover to reveal a required action.
- Respect reduced-motion preferences and provide audio/mute controls.
- Do not force screen rotation. A gentle rotate suggestion is acceptable if the battle layout benefits from landscape.
- Keep the lobby, character selection, battle, results, settings and match history usable on phones.
- Use original placeholders or locally created simple SVG/CSS artwork until suitable assets are provided. Do not scrape copyrighted game art or use assets with unclear licenses.

## 5. Autonomous implementation policy

The owner has explicitly authorized Claude Code to implement the complete project across all milestones without asking for approval after each milestone. Proceed sequentially through `docs/IMPLEMENTATION_PLAN.md` in the current task. Do not stop after the scaffold or after a milestone merely to request permission to continue.

Autonomy does not mean skipping engineering discipline:

- Keep milestones internally separated and update `docs/BUILD_LOG.md` after each one.
- At each milestone boundary, run its acceptance checks, fix regressions, and only then continue.
- Preserve working code and avoid broad rewrites.
- Make reasonable, conservative decisions where the documents leave implementation details open; record consequential choices in `docs/DECISIONS.md`.
- Do not ask the owner routine questions. Ask for input only when progress genuinely requires an external secret, account ownership/consent, a purchase, an irreversible action, or a decision that cannot safely be inferred. Finish all independent work first and document the exact remaining action.
- Never invent credentials, claim external setup is complete, or publish/deploy to an account without the required credentials and authorization.
- Do not claim a real-device test occurred unless it actually did. Provide a concise manual device-test checklist if physical devices are not available.

## 6. Testing and engineering completion standards

A feature is not complete merely because code was generated. For every milestone, add tests for new behavior and important failure cases, run formatting/linting, type checking, unit/integration tests and production build, and fix failures caused by the implementation before proceeding. Keep exact command results in `docs/BUILD_LOG.md`.

Do not claim a build, test, deployment or manual browser check succeeded unless it was actually run and passed. Do not leave silent placeholder implementations for acceptance criteria. If an external service cannot be configured because credentials are unavailable, implement and verify the local code path and clearly label production integration as blocked rather than faking success.

## 7. Scope discipline

- Build from a fresh repository in small, reviewable milestones, but execute all milestones autonomously in sequence when the owner has requested full implementation.
- Prefer a simple, maintainable implementation over speculative abstraction.
- Use TypeScript strict mode. Avoid `any`; explain and isolate unavoidable exceptions.
- Keep the combat engine pure and independent of React, Phaser, Express, Socket.IO and the database.
- The backend is authoritative. The browser may request an action and render events; it must never calculate or submit authoritative damage, health, mana, cooldown or win/loss values.
- Validate all network input at the server boundary (for example with Zod).
- Use stable IDs for characters, abilities, actions and dialogue triggers. Do not use display text as an identifier.
- Keep balance values in typed configuration/data, not scattered magic numbers.
- Use deterministic/injectable randomness in the combat engine. Never call `Math.random()` inside core combat resolution.
- Persist enough match/round state to recover after a page refresh or temporary disconnect.
- Make action submission idempotent and reject duplicate or stale submissions.
- Keep server logs useful but never log passwords, session secrets, cookies or full authentication tokens.
- Do not expose database credentials or privileged keys in browser code.
- Do not add unnecessary services, dependencies, payments, analytics or unrelated features.

## 7. Source-of-truth files

If a game rule changes, update `docs/COMBAT_RULES.md` first and add/update tests in the same milestone.

If a screen, feature or product scope changes, update `docs/PRODUCT_SPEC.md` or `docs/PERSONALIZATION.md` first.

If the architecture, authentication, persistence or deployment changes, update `docs/TECHNICAL_DESIGN.md` and `docs/DECISIONS.md` first.

Keep `docs/IMPLEMENTATION_PLAN.md` current as milestones are completed. Do not mark a milestone complete until its acceptance checks pass.

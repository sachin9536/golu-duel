# Golu Duel — Upgrade Implementation Plan (rules 2.0.0)

Normative rules: `COMBAT_RULES.md` §15. Balance rationale and simulation: `UPGRADE_BALANCE.md`.
Audit: `UPGRADE_AUDIT.md`. Test evidence: `UPGRADE_TEST_REPORT.md`.

The phases run in order. Each phase ends only when format, lint, typecheck and tests pass. Each phase is
logged in `BUILD_LOG.md`.

## Phase 0 — Safety and baseline

- Wait for the in-flight UI overhaul to land, so files are not edited concurrently.
- Snapshot the source tree (excluding `node_modules`, `dist`, `test-results`) to a timestamped tarball
  **outside** the repository. This is a non-destructive copy; the repository has no git commits.
- Run the full baseline: format, lint, typecheck, unit/integration tests, build, e2e. Record the results
  in `UPGRADE_TEST_REPORT.md`, separating pre-existing failures.

## Phase 1 — Engine (`packages/combat-engine`)

- **Types:**
  - `ArenaId`, `RoundEventId`, `ActionCategory`, `PlayerPassiveState`;
  - `MatchState.arenaId` and `roundEvent`;
  - `PlayerState.passive` and `predictionReadyOnRound`;
  - `SubmittedAction.prediction?`;
  - new action IDs (3 bluffs and 6 character ultimates);
  - new events (`ROUND_EVENT`, `PASSIVE_*`, `PREDICTION_RESOLVED`, `DECOY_TRIGGERED`, `FAKE_ULTIMATE`,
    `REFLECTED`).
- **Config:** `ARENAS`, `ROUND_EVENTS`, `PASSIVES` tables, `category` on every action, `PREDICTION`
  constants, `RULES_VERSION = '2.0.0'`.
- **API changes:**
  - `createInitialState(chars, { arenaId })`;
  - `startNextRound(state, random)`, which draws the event;
  - `normalizeState(state)`, which upgrades v1 to v2;
  - `getActionAvailability` and `validateAction`, which take the prediction surcharge and Chaos Round
    into account.
- **Resolver:** insert the arena, event and passive hooks into the existing 14 steps without reordering
  them.
- **Tests:**
  - keep all v1 tests that are still valid;
  - rewrite the passive tests;
  - add spec tests for every §15 rule, property tests (determinism, invariants with the new systems) and a
    v1→v2 normalisation test.
- **Balance simulator:** `packages/combat-engine/scripts/simulate.ts`, a deterministic heuristic bot
  run over every character pairing and arena. Its output goes into `UPGRADE_BALANCE.md`.

## Phase 2 — Shared and server

- **Shared:**
  - display content for arenas, events, passives, the new actions and categories;
  - `ActionSubmitSchema.prediction` (optional);
  - `MatchView.arena`, `roundEvent`, per-player `passive`, `predictionReadyOnRound` and `catSkin`;
  - new dialogue triggers (prediction correct, decoy, fake ultimate, reflection, arena intro,
    comeback);
  - `CAT_SKINS` and the profile-settings schema.
- **Server:**
  - pick the arena at match creation (crypto RNG);
  - additive migration `0002`: `matches.arena_id text NULL`;
  - pass the seeded round random source into `startNextRound`;
  - load stored states through `normalizeState`;
  - store the prediction privately inside the existing action commitment;
  - persist the cat skin in the profile settings.
- **Tests:** arena persistence, prediction hidden until resolution, event draws recorded,
  v1 in-progress match continues, cat skin settings validated.

## Phase 3 — Web

- **Battle:**
  - arena theming (backdrop palette and particles per arena) and an arena intro banner;
  - round-event banner and HUD chip;
  - passive indicators with stacks;
  - a category prediction picker in the lock bar (cost shown, disabled when not ready);
  - new action cards, with a "bluff" tag where it applies;
  - reveal animations for prediction and bluff.
- **Companion:**
  - a persistent cat beside each player, from match start, with idle animation;
  - reactions on hit, dodge, win, loss, Billi summon and correct prediction;
  - the skin chosen in Settings (classic, royal, shadow, fire, frost), all available with no locked
    items.
- **Audio:**
  - procedural Web Audio music, generated in code so there is no licensing risk, with per-arena moods;
  - master, music, SFX and dialogue volume controls plus mute, persisted in the profile settings.
- **Tests:** reducer and choreography for the new events, and the settings UI. Extend the e2e duel with
  prediction, plus visual screenshots.

## Phase 4 — Documentation and report

- Update `README.md`, `BUILD_LOG.md`, `DECISIONS.md` (new D-entries), `PRODUCT_SPEC.md`,
  `PERSONALIZATION.md` (companion and skins) and `REALTIME_PROTOCOL.md`.
- Finalise `UPGRADE_TEST_REPORT.md` with the exact command results.

## Risks and mitigations

| Risk                                     | Mitigation                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| A v1 in-progress match breaks            | `normalizeState` plus a dedicated server test                                        |
| The bigger action list overwhelms phones | Group the action bar by category tabs; keep 48 px targets                            |
| Balance outliers                         | Simulator gate: no pairing beyond 60/40 under the heuristic bot; tune in config only |
| Hidden information leaks                 | Predictions go through the same commitment path as actions; leak test extended       |

# Golu Duel — Upgrade Audit (pre-upgrade baseline)

**Date:** 2026-12-18 · **Audited rules version:** 1.0.1 · **Auditor:** Claude Code (lead engineer)

## 1. Repository and state of version control

- npm-workspaces monorepo: `packages/combat-engine`, `packages/shared`, `apps/server`, `apps/web`, plus
  `drizzle/` (migrations), `e2e/` (Playwright) and `docs/`.
- **Git:** the repository has **no commits**. All files are untracked (`git status` shows 23 top-level
  entries). Nothing can be "discarded" through git, but nothing can be restored through it either. Before
  the gameplay upgrade starts, a full source snapshot (excluding `node_modules`) is written outside the
  repository as a safety net (see `UPGRADE_IMPLEMENTATION_PLAN.md` §0).
- A separate **UI "game-feel" overhaul** (presentation only: arena visuals, HUD, menus, sound) was in
  progress when this audit was written (`docs/UI_ART_DIRECTION.md`). The gameplay upgrade starts after it
  lands, so the two never edit the same files concurrently.

## 2. Architecture (unchanged by the upgrade)

| Layer    | Implementation                                                                                                                                                                                                                                                                   |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules    | `packages/combat-engine`: pure TS. `createInitialState`, `validateAction`, `getActionAvailability`, `resolveRound`, `startNextRound`, seeded PRNG (sfc32/cyrb128), recording/scripted random sources. All balance numbers live in `src/config.ts`.                               |
| Contract | `packages/shared`: Socket.IO event names + Zod schemas, player-safe `MatchView`, phrase catalogue, display catalogue, deterministic auto-dialogue selection.                                                                                                                     |
| Server   | Express 5 + Socket.IO 4 + Drizzle/PostgreSQL. Argon2id two-slot accounts, PG sessions, Origin/CSRF guard, per-match mutex + `SELECT … FOR UPDATE`, exactly-once resolution, history/stats, taunts, rate limits, revocation sweep.                                                |
| Web      | React 19 + Vite 8. Phaser 3.90 arena (lazy chunk) that renders the server's events through the pure `choreography.ts` mapping. Synthesised Web Audio effects.                                                                                                                    |
| DB       | `users` (slot 1/2 enforced), `player_profiles` (settings_json), `session`, `matches` (state_json, state_version), `match_players`, `match_rounds` (private commitments, RNG seed, draws, before/after snapshots), `match_events`, `player_taunts`. RLS enabled with no policies. |
| Deploy   | `render.yaml` (single Node service) + Supabase docs. Not deployed.                                                                                                                                                                                                               |

## 3. Feature inventory (status before the upgrade)

**Fully implemented and verified:** login/logout, two-account restriction, private lobby and presence,
create/join/character select/ready, hidden simultaneous actions, exactly-once server resolution,
reconnect/refresh recovery, forfeit, rematch, results, history, leaderboard, custom taunts, the nine
personalised phrases with their abilities (Banka Yadav Attack 36 dmg/100 charge; Lallu Defence
Manipulator 25 shield; dosto ke sath hu = Dodge; beheni pagali = counter dialogue; Billi summon with three
seeded outcomes; khushi mana steal; cosmetic taunts), auto-dialogue, the Billi cosmetic companion after a
summon, synthesised SFX, mute and volume settings, and reduced motion.

**Combat systems present (rules 1.0.1):**

- 18 actions: 5 shared spells, 3 shared defences, 6 signatures, 3 Golu specials, and the shared
  ultimate.
- Status effects: Burning, Soaked, Frozen, Cursed.
- Shields with a cap of 30 and expiry.
- Ultimate charge from health damage.
- Flat passives:
  - Pyromancer: Fireball +2.
  - Frost Witch: Frozen lasts 2 rounds.
  - Stormcaller: +2 Lightning damage vs Soaked.
  - Necromancer: Shadow Drain heals 7.
  - Earth Guardian: Stone Wall gives 20 shield.
  - Shadow Mage: first successful Dodge refunds 1 mana.

**Partially implemented:**

- Character-specific ultimates: not present (Banka Yadav Attack is shared).
- Background music: no music channel (the profile schema reserves `musicVolume`).
- A persistent cat companion: only appears after a Billi summon.

**Not implemented:** arenas, round events, prediction, bluffing actions, spell reflection, cat cosmetics,
and the new contextual dialogue (prediction / bluff / comeback).

**Broken:** none known.

- The last full verification ran after the hardening pass, the dev-seed change, and the UI overhaul's
  first state: 460 unit/integration tests, 9 e2e and the build all passed.
- The dev server errors that the owner saw (`ui-kit.css` missing) were a transient mid-edit state of the
  running UI overhaul, not a defect in committed work.

## 4. Existing data that must survive

Dev database at audit time:

- 2 users;
- 7 custom taunts;
- **1 in-progress match with 7 rounds** (`state_json.rulesVersion = '1.0.1'`);
- 0 completed matches.

Consequences:

- The v2 engine must load v1 states. A `normalizeState()` upgrade fills the new fields with neutral
  defaults: neutral arena, no event, zero passive stacks.
- Migrations must be additive only.
- History must render matches that have no arena.

## 5. Technical debt and risks

- The engine's `startNextRound` takes no random source. Round events need one, so its signature changes
  (server call site updated in the same change).
- `MatchView` exposes exact opponent numbers (mana, charge). Bluffing must be designed around information
  that is genuinely hidden (pending action + prediction), not by faking public numbers.
- The 212 spec tests encode the v1 passives. Replacing passives requires updating them alongside
  `COMBAT_RULES.md`.
- `ActionId` is used in exhaustive `Record`s (shared display catalogue, web). Adding actions is a
  coordinated change across engine, shared and web.
- There is no automated real-device testing (Playwright emulation only).

## 6. Proposed upgrade architecture (summary — full rules in `COMBAT_RULES.md` §15)

- **Engine (data-driven):** `ARENAS`, `ROUND_EVENTS`, `PASSIVES` config tables; `ActionCategory` on
  every action; `SubmittedAction.prediction`. New actions: three bluff/counter actions and six character
  ultimates. Rules version 2.0.0 with a v1→v2 state normaliser.
- **Server:**
  - pick the arena with crypto RNG at match creation, recorded and shown during character select;
  - resolve round events through the same recorded round RNG stream;
  - keep predictions private like actions (stored in the existing `pN_action` JSONB);
  - one additive migration (`matches.arena_id`);
  - expose the cat cosmetic through the profile settings.
- **Shared:** new display content, schema fields (`prediction`, `catSkin`), dialogue triggers.
- **Web:**
  - arena themes;
  - event and passive banners and indicators;
  - a prediction picker;
  - new action cards;
  - a persistent cat companion with reactions and skins;
  - synthesised music and ambience with master/music/effects/dialogue volumes.

## 7. Compatibility notes

- Rules v2 changes the passives. The single in-progress v1 match continues under v2 rules with the
  neutral arena. This is documented, not hidden.
- Protocol changes are additive. `prediction` is an optional field; old clients still work.

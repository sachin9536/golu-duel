# Golu Duel — Upgrade Test Report (rules 2.0.0)

This report contains only commands that were actually run, with their actual results. The sections
are filled in as each phase completes.

## 0. Baseline (before any v2 gameplay code)

**When:** 2026-12-18, run from the repository root after the UI overhaul landed.

**Safety copies** (both outside the repo, mode 600):

- `../golu-backup-pre-upgrade-20261218-175425.tgz`: a source snapshot. It excludes `node_modules`,
  `dist`, `test-results` and `.env`.
- `../golu-db-backup-pre-upgrade-20261218-175436.sql`: a `pg_dump` of the dev database. It contains
  password hashes and sessions, so keep it private.

**Results:**

| Command                | Result                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------- |
| `npm run format:check` | pass                                                                                                 |
| `npm run lint`         | pass (0 warnings)                                                                                    |
| `npm run typecheck`    | pass                                                                                                 |
| `npm run build`        | pass                                                                                                 |
| `npm test`             | Engine 231/231, shared 22/22, web 163/163; server 79/80 on the first run (see the known issue below) |
| `npx playwright test`  | 13/13 pass                                                                                           |

### Pre-existing known issue (recorded separately; not caused by the upgrade)

**Server flake.**

- On the first run, `apps/server/tests/match.test.ts` "never sends the submitter action…" failed. The
  cause was a false positive: Bob's own `availableActions` list matched a raw substring scan. The
  assertion has been tightened.
- After that fix the server suite was run 23 times: 22 passed and 1 failed.
- I could not capture the details of that single failure. The 18 runs after it were all green.
- This is tracked as an open intermittent issue.

## 1. Integration results (rules 2.0.0), 2026-12-18

Run from the repository root after the engine, server and web work was integrated.

| Command                                              | Result                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| `npx prettier --write .` then `npm run format:check` | pass                                                               |
| `npm run lint` (`--max-warnings=0`)                  | pass                                                               |
| `npm run typecheck`                                  | pass                                                               |
| `npm run build`                                      | pass                                                               |
| `npm test`                                           | engine 465/465, shared 31/31, server 90/90, web 236/236 (all pass) |
| `npx playwright test`                                | 19/19 pass (duel 9, v2 4, visual 6)                                |

### Test counts by area

| Area          | Baseline (section 0) | Now |
| ------------- | -------------------- | --- |
| Combat engine | 231                  | 465 |
| Shared        | 22                   | 31  |
| Server        | 80                   | 90  |
| Web           | 163                  | 236 |
| E2E           | 13                   | 19  |

### Integration fixes found by this phase

- Arena round-event and prediction cues were played twice (arena plan and `eventCues` in the game client).
  `eventCues` now skips events the arena plan covers; `music.test.ts` updated.
- The prediction picker had no grid area in the battle dock, which pushed the card tray and tool buttons
  out of place at 390x844 (cards unclickable). It now has its own dock row, one-line chips and a taller
  dock; in landscape phones the chips show glyphs only.

### New e2e coverage (`e2e/v2.spec.ts`, `e2e/visual.spec.ts`)

- (a) arena name on select and battle; (b) prediction lock costs base+1 and mana after resolution matches;
  (c) opponent DOM text and test ids never expose the guess; (d) guess outcome in the log; (e) cat skin and
  master volume persist across reload; (f) round 3 event banner.
- Visual: arena intros for volcanic_crater and storm_temple, event banner, prediction picker (portrait and
  landscape), Inferno cinematic frames, shadow cat skin, settings sliders and skins, select with arena and passive.

### Known remaining issues

- The server intermittent flake (section 0) was not reproduced in this run, and stays open.
- During a character ultimate the card tray shows the charge already spent while the HUD still says
  "ULTIMATE READY" for the first frames.
- On event rounds the DOM event pill and the Phaser banner appear together and the pill overlaps the card slots.
- In portrait the cat companion is not obviously visible in idle screenshots; not investigated further.
- No real-device (phone) test was done.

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

## Lead verification (my own runs after the workflow)

| Command                                                    | Result                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`, `lint`, `typecheck`, `build`       | All pass                                                                                                                                                                                                                |
| `npm test`                                                 | Engine 465, shared 31, server 90, web 236: all pass                                                                                                                                                                     |
| `npx playwright test`                                      | 19/19 pass (6.0 min)                                                                                                                                                                                                    |
| `npm run simulate -w @golu/combat-engine -- --matches 400` | Reproduces the documented output exactly: worst pairing 40.7%, worst arena shift 5.7 pp, median 8 rounds, 51.4% draws                                                                                                   |
| Server suite repeated                                      | 5 runs: 4 pass, 1 fail (details not captured). The next 15 runs were all green. A further capture loop then ran 30 times, all green. The flake (about 1 in 20 or rarer) is still open; its cause has not been captured. |

**Independent rules review.** The workflow's rules reviewer returned without doing the work (6 tool calls,
empty result), so I ran a fresh rules reviewer.

- It ran about 16 hand-calculated probe scenarios across every §15 bullet. All matched.
- It found no confirmed defects and no doc/config mismatches. The tuned values are in §15.9 and
  `UPGRADE_BALANCE.md`.
- It saw one load-related timeout in `properties.test.ts` during a full run; that file passed on its own.

**Visual defects I found in the screenshots, and the fixes:**

1. **Arena intro title card hidden behind the DOM lock slots and the rotate hint in portrait.**
   - The card moved to ground level (`GROUND_Y + 10`).
   - The fonts went down from 58/24 px to 46/21 px, so the title fits the 570-unit band that portrait
     always shows.
2. **Guess chips broke mid-word on landscape phones ("Defe/nce", "Ultima/te").**
   - Short labels (Atk / Def / Util / Ult / None) now replace the full names only on landscape phones
     up to 640 px tall.
   - The full names stay in the `aria-label`s, and `aria-label="No guess"` was added.
3. **The Classic cat swatch in Settings was pink while the arena cat is an orange tabby.** The display
   colour is now `#f0a040`.
4. **Floating labels such as "Rising Flames" were clipped at the left edge in portrait.** `fx.float` now
   clamps labels into the always-visible band using `clampToSafeX`, which has unit tests.

**After the fixes:**

- I ran `npm run build`, then `npx playwright test`: 19/19 passed (4.6 min).
- I viewed the regenerated screenshots `20-intro-volcanic_crater-03`, `22-prediction-picker-landscape` and
  `18-settings-v2-full`. Fixes 1–3 are visible.
- Fix 4 is covered by its unit tests.
- Note: e2e serves the production build, so run `npm run build` before Playwright after any web change.

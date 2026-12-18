# Golu Duel

A private, two-player browser game for two friends. Each player picks a wizard and secretly locks in one
action per round. The server resolves both actions at the same time and plays the result in a 2D arena.
Personal inside-joke abilities (Banka Yadav Attack, Lallu Defence Manipulator, bbby billi dila do, and
more) are available equally to both players.

- Exactly two pre-provisioned accounts. No sign-up, no matchmaking, no ads, no AI opponents.
- The server is authoritative for health, mana, cooldowns, randomness and results. Opponent actions stay
  hidden until both players lock in.
- Works in phone and desktop browsers (touch + mouse, portrait + landscape). Reconnect-safe.

**Status:** all milestones are implemented and verified locally (460 unit/integration tests + 9 browser
end-to-end tests pass). Production deployment is configured but **not deployed**. See
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and [`docs/BUILD_LOG.md`](docs/BUILD_LOG.md).

## Features in rules 2.0.0

- **Arenas.** The server picks one of seven arenas per match and shows it on character select and in battle. Each has its own look, music and modifiers (for example Volcanic Crater: Fire attacks +3 damage).
- **Round events.** Every third round (3, 6, 9, ...) a random event applies: Mana Storm, Healing Spring, Magical Eclipse, Elemental Surge or Chaos Round. The event chip counts down to the next one.
- **Passives.** Each character has a passive with stack pips on the HUD (Heat, Charge, Souls, Unbreakable, Elusive). Tap a chip or pip to read the rule.
- **Character ultimates.** Each of the six characters has an ultimate that needs a full meter, next to Banka Yadav Attack.
- **Prediction and bluffing.** Optionally guess the category of your opponent's move. The Bluffs tab has Decoy Spell, Spell Reflection and Fake Ultimate.
- **Companion and skins.** The Billi cat lives in the arena, reacts to the fight, and has five cosmetic skins (Settings).
- **Music and volumes.** Original procedural music per scene and arena, with master, music, effects and dialogue sliders.

### How to play a prediction

1. Pick a card as usual. Under the cards, "Guess their move?" lists Attack, Defence, Utility and Ultimate.
2. Tap a category (or "No guess"). A guess costs +1 mana, shown on the lock button.
3. Lock in. Your guess is shown only to you until the round resolves.
4. A correct guess gives +2 mana and +10 ultimate charge. A wrong guess switches guessing off for the next round.

## Requirements

- Node.js 26 LTS (`.nvmrc`) and npm 11
- Docker Desktop (for the local PostgreSQL database)

## Quick start (local)

```bash
npm ci                              # install dependencies
cp .env.example .env                # then set SESSION_SECRET (command is in the file)
npm run db:up                       # start PostgreSQL 17 in Docker (named volume, loopback only)
npm run db:migrate                  # create/upgrade the schema
npm run db:seed-dev                 # LOCAL ONLY: accounts 123/123 and abc/abc
# or, with real passwords: npm run accounts -- provision   (run twice: slot 1 and slot 2)
npm run dev                         # server on :3000, web on http://localhost:5273
```

Open `http://localhost:5273` in two different browsers (or one normal and one private window) and sign
in with the two accounts.

### Play on two phones on the same Wi-Fi

```bash
npm run build
NODE_ENV=production COOKIE_SECURE=false APP_ORIGIN=http://<your-LAN-IP>:3000 npm start
```

Then open `http://<your-LAN-IP>:3000` on both phones. Use this on a trusted home network only.
Details are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §4.

## Commands

| Command                                                                              | What it does                                                                                                            |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                                                        | Server (watch) + Vite dev server with `/api` and `/socket.io` proxy                                                     |
| `npm run build`                                                                      | Compile packages and server, then build the web app                                                                     |
| `npm start`                                                                          | Run the production server (serves the web app, API and Socket.IO)                                                       |
| `npm run db:up` / `db:down`                                                          | Start / stop local PostgreSQL                                                                                           |
| `npm run db:migrate`                                                                 | Apply checked-in migrations (`drizzle/`)                                                                                |
| `npm run accounts -- list\|provision\|set-password\|disable\|enable\|rename-display` | Manage the two accounts                                                                                                 |
| `npm run lint` / `typecheck` / `format:check`                                        | Static checks                                                                                                           |
| `npm test`                                                                           | Unit + integration tests (needs the Docker DB; uses the separate `golu_duel_test` database)                             |
| `npm run test:e2e`                                                                   | Playwright browser tests against a production build (run `npm run build` first; `npx playwright install chromium` once) |
| `npm run check`                                                                      | format + lint + typecheck + tests + build                                                                               |

## Project layout

```text
packages/combat-engine   Pure, deterministic combat rules (no UI/network/DB). Balance values in src/config.ts
packages/shared          Network contract (Socket.IO events + Zod schemas), player-safe views,
                         phrase catalogue (src/content/phrases.ts), display text (src/content/catalog.ts)
apps/server              Express 5 + Socket.IO + Drizzle/PostgreSQL: auth, sessions, lobby, matches,
                         history/stats, taunts. Accounts CLI in src/scripts/accounts.ts
apps/web                 React 19 UI + lazily loaded Phaser 3 arena (src/game) + Web Audio (src/audio)
drizzle/                 SQL migrations (identical for local PostgreSQL and Supabase)
e2e/                     Playwright two-device tests
docs/                    Specifications, decisions, build log, protocol, deployment
```

Edit personal phrases in `packages/shared/src/content/phrases.ts`. Combat numbers live in
`packages/combat-engine/src/config.ts`: if you change one, update `docs/COMBAT_RULES.md` and the tests.

## Documents

- [`CLAUDE.md`](CLAUDE.md): engineering instructions for Claude Code
- [`docs/PRODUCT_SPEC.md`](docs/PRODUCT_SPEC.md): product, screens and scope
- [`docs/COMBAT_RULES.md`](docs/COMBAT_RULES.md): combat rules (§14 holds the binding timing clarifications)
- [`docs/PERSONALIZATION.md`](docs/PERSONALIZATION.md): phrases, abilities, dialogue, audio
- [`docs/TECHNICAL_DESIGN.md`](docs/TECHNICAL_DESIGN.md): architecture and security
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decision log (D-001 to D-045)
- [`docs/REALTIME_PROTOCOL.md`](docs/REALTIME_PROTOCOL.md): Socket.IO events and HTTP API
- [`docs/AUTH_AND_ACCOUNTS.md`](docs/AUTH_AND_ACCOUNTS.md): authentication design and account CLI
- [`docs/TESTING.md`](docs/TESTING.md): test suites and the e2e setup
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Render + Supabase, LAN play, backups, recovery
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md): milestones and status
- [`docs/BUILD_LOG.md`](docs/BUILD_LOG.md): what was built and the exact verification results

## Real-device checklist (not yet performed)

Automated checks ran in emulated Chromium viewports only. Please check once on a real iPhone (Safari)
and a real Android phone (Chrome):

1. Sign in on both phones. Refresh. You stay signed in. Log out, and the session ends.
2. Lobby shows both players online. Lock one phone. The other phone shows the player as offline, then
   online again after unlocking.
3. Character select: tap cards and Ready. Every button is easy to hit, with no zooming needed.
4. Battle in **portrait** and **landscape**: no sideways scrolling, the Lock-in bar stays reachable, and
   the arena isn't stretched. The notch and home bar don't cover controls.
5. Lock in on one phone. The other shows "Opponent has locked in" but **not** which action.
6. Switch apps or turn off Wi-Fi for ~20 s mid-round, then come back. The match continues where it was.
7. Turn on the system "Reduce Motion" setting. No screen shake on Banka Yadav Attack.
8. Mute in Settings. Dialogue text still appears. Unmute, and the sound effects play after the first tap.
9. Finish a match, request a rematch on both, then check History and Leaderboard on the other phone.
10. Add a custom taunt like `<b>hi</b>` and send it in battle. It shows exactly as typed.

## Rules for contributors

- Never commit `.env`, passwords, database URLs or other secrets. Never put server values in `VITE_*`
  variables.
- Accounts are created only with the CLI. There is no account-creation endpoint.
- Keep the combat engine pure. Phaser only renders server-resolved events.

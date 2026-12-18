# Testing

- Unit/integration: `npm test` (combat-engine, shared, server against the Postgres test DB `golu_duel_test`, web with mocked socket port).
- Browser E2E: `npm run build` then `npm run test:e2e` (needs `npx playwright install chromium` once).
  - `playwright.config.ts` generates test-only passwords and a session secret at runtime (never committed) and starts `e2e/serve.mjs` on port 3199.
  - `e2e/serve.mjs` refuses any database whose name does not end in `_test`, drops/recreates the schema, migrates, provisions two accounts through the accounts core, then boots `apps/server/dist/server.js` with NODE_ENV=production (single origin, serves apps/web/dist).
  - `e2e/duel.spec.ts` is one serial story with two browser contexts: login failure/success, lobby presence, create/join, select/ready, hidden info, refresh restore, a full natural match via UI, rematch, history/leaderboard, literal HTML taunt, logout. Layout checks (no horizontal overflow, key buttons >= 44px) run at 360x740, 740x360, 390x844, 1280x800 on login, lobby, select, battle, result; screenshots go to `test-results/screens/`.
- The e2e server runs the built output: rebuild (`npx tsc -b && npm run build`) after changing server or web code.
- Not covered: real devices, iOS audio unlock, Phaser pixel output beyond screenshots, dialogue audio clips.

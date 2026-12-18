# Auth and accounts

## Design

- Exactly two accounts, enforced by `users.slot` (CHECK in (1,2), UNIQUE). No registration endpoint exists.
- Usernames are stored trimmed/lowercase (`[a-z0-9_]`, 3-32). Passwords: argon2id (m=19456 KiB, t=2, p=1), 12-200 chars.
- Sessions: express-session + connect-pg-simple (table `session`, created by migration). Cookie `golu.sid`: HttpOnly, SameSite=Lax, Path=/, 30 days rolling, Secure per `COOKIE_SECURE` (default true in production). Session id is regenerated on login.
- CSRF (D-021): every POST/PUT/PATCH/DELETE under `/api` needs an `Origin` (or `Referer`) in `APP_ORIGIN`, else 403 `forbidden_origin`; bodies must be `application/json` (415 otherwise).
- Login failures (unknown user, wrong password, disabled) return the same 401 `invalid_credentials`; unknown users are verified against a dummy hash. Rate limit: 10 failed attempts / 15 min per IP and per (username, IP) pair, then 429. The username bucket includes the IP so an anonymous attacker cannot lock the real player out from another address.
- Endpoints: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET|PATCH /api/profile`.
- `createApp` returns `sessionMiddleware` and `originGuard.isAllowedOrigin` for reuse by Socket.IO (Milestone 2).

## Environment

`DATABASE_URL`, `DATABASE_SSL` (`require` or empty), `SESSION_SECRET` (>= 32 chars, required), `APP_ORIGIN` (comma-separated), `COOKIE_SECURE`, `TRUST_PROXY`, `PORT`, `NODE_ENV`.

## Migrations

`npm run db:generate` (after editing `apps/server/src/db/schema.ts`), `npm run db:migrate`.

## Accounts CLI

Passwords come only from a hidden TTY prompt (entered twice) or `--password-stdin`; never argv/env.

```
npm run accounts -- list
npm run accounts -- provision [--slot 1|2] [--username NAME] [--display-name NAME] [--password-stdin] [--yes]
npm run accounts -- set-password <username> [--password-stdin]
npm run accounts -- disable <username>
npm run accounts -- enable <username>
npm run accounts -- rename-display <username> <display name>
```

Re-provisioning an occupied slot asks for confirmation (or `--yes`) and signs out the old user. `set-password` and `disable` delete that user's sessions.

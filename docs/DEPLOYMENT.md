# Golu Duel — Deployment, Operations and Recovery

**Status:** configured, **not deployed**. Deploying requires the owner's own Render and Supabase
accounts and their explicit go-ahead. No account, project, domain or paid plan was created during the
build.

Architecture (D-009, D-010): one Node service serves the built web app, `/api/*` and `/socket.io` from a
single HTTPS origin. Only that server talks to PostgreSQL. The browser never receives database
credentials or session secrets.

## 1. Environment variables

| Variable          | Where it's used                              | Production value                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`        | server                                       | `production`                                                                                                                                                                                                               |
| `PORT`            | server                                       | set by Render automatically                                                                                                                                                                                                |
| `DATABASE_URL`    | server, migrations, accounts CLI             | Supabase connection string (secret)                                                                                                                                                                                        |
| `DATABASE_SSL`    | server                                       | `require`                                                                                                                                                                                                                  |
| `DATABASE_SSL_CA` | server (optional)                            | Supabase CA certificate PEM, if Node rejects the chain                                                                                                                                                                     |
| `SESSION_SECRET`  | server                                       | ≥ 32 random characters (Render `generateValue`) (secret)                                                                                                                                                                   |
| `APP_ORIGIN`      | server (CSRF/Origin and Socket.IO allowlist) | exact public origin, e.g. `https://golu-duel.onrender.com`. Required in production (startup fails if unset or not an http(s) URL); entries are normalised via `new URL(o).origin`, so a trailing slash or path is stripped |
| `TRUST_PROXY`     | server                                       | `true` behind Render's TLS proxy (needed for Secure cookies and rate-limit IPs)                                                                                                                                            |
| `COOKIE_SECURE`   | server                                       | leave empty (defaults to `true` in production)                                                                                                                                                                             |

Never prefix any of these with `VITE_`. Only `VITE_PUBLIC_*` variables can reach the browser bundle, and
the app currently uses none.

## 2. Supabase (production PostgreSQL)

1. Create a Supabase project (owner action). Choose a region close to the players.
2. Project Settings → Database → Connection string. Use the **session pooler** (port 5432) or the direct
   connection. Do **not** use the transaction pooler (port 6543): `express-session` and the match
   transactions rely on session-level behaviour.
3. Put the URL into Render as `DATABASE_URL`, with `DATABASE_SSL=require`.
4. If the server logs `self-signed certificate in certificate chain`, download the CA certificate from
   Project Settings → Database → SSL Configuration and paste it into `DATABASE_SSL_CA`. Certificate
   verification stays on. Do not disable it.
5. The schema is created only by the checked-in migrations (`drizzle/`). Do not create tables in the
   Supabase UI. Supabase's REST/Data API is unused; you may disable it in the dashboard. Migration
   `0001_enable_rls.sql` enables Row Level Security with **no policies** on every table, so the
   anon/authenticated API roles can never read game data even if the Data API stays on. Never add
   RLS policies or `FORCE ROW LEVEL SECURITY`. Only the server's direct Postgres connection (the
   table owner, which bypasses RLS) is used.

## 3. Render (single web service)

1. Push this repository to a private Git repository (owner action).
2. In Render choose **New → Blueprint** and select the repository. `render.yaml` defines the service:
   - build: `npm ci --include=dev && npm run build`
   - pre-deploy: `npm run db:migrate:prod` (paid instance types only)
   - start: `npm start` (`node apps/server/dist/server.js`)
   - health check: `/health`
3. Enter `DATABASE_URL`, `APP_ORIGIN` (and `DATABASE_SSL_CA` if needed). `SESSION_SECRET` is generated.
4. **Migrations.** These run as a controlled step, never at server start.
   - Paid plan: the pre-deploy command runs them.
   - Free plan: run them from your machine before the first deploy, without saving the URL anywhere:
     `DATABASE_URL='<supabase url>' DATABASE_SSL=require npm run db:migrate`
     Type it at the prompt; your shell history may record it. Alternatively, run
     `npm run db:migrate:prod` from the Render shell.
5. **Provision the two accounts** once the database is migrated. Use either:
   - the Render shell (paid plans only; free instances have no shell): `npm run accounts:prod -- provision`
     (run it twice, slot 1 and slot 2), or
   - your machine, with `DATABASE_URL` set as above: `npm run accounts -- provision`.
   - if your network blocks direct database connections (e.g. a corporate network): run
     `npm run accounts -- sql` (no database connection needed). It asks for both players' usernames and
     passwords and prints SQL containing only argon2id hashes; paste it into Supabase → SQL Editor → Run.
     Passwords are typed at a hidden prompt and never echoed or logged.
6. Open the service URL on both devices, sign in, and play.

Free Render instances sleep after inactivity. The first load can take ~30–60 s. Open sockets drop when
an instance sleeps, and clients reconnect automatically. No match is ever forfeited by a disconnect.

### Verify after deployment (owner checklist)

- `https://<app>/health` returns `{"status":"ok","db":"ok"}` (HTTP 200). When the DB is unreachable (or the 2 s probe times out) it returns HTTP 503 `{"status":"degraded","db":"error"}`; the environment name is no longer exposed. The production client bundle is built without sourcemaps.
- DevTools → Application → Cookies: `golu.sid` is `HttpOnly`, `Secure`, `SameSite=Lax`.
- DevTools → Network → WS: `/socket.io/?EIO=4&transport=websocket` is connected (101).
- `POST /api/auth/register` returns 404. An unknown username gets a generic error.
- Play one full match from two devices, refresh mid-match on one, and check History afterwards.

## 4. Local network play (same Wi-Fi, no cloud)

For playing on two phones on the same home network without deploying:

```bash
npm run db:up && npm run db:migrate          # once
npm run build                                # after every code change
# Stop `npm run dev` first (it also uses port 3000). Find your LAN IP with: ipconfig getifaddr en0
NODE_ENV=production COOKIE_SECURE=false APP_ORIGIN=http://<your-LAN-IP>:3000,http://localhost:3000 \
  node --env-file=.env apps/server/dist/server.js
```

`npm start` alone does not read `.env`, so the server would refuse to start without
`SESSION_SECRET`/`DATABASE_URL`. `--env-file=.env` loads them, and variables set on the command line take
precedence. `APP_ORIGIN` must list the exact address typed in the browser. If it doesn't, login fails
with a generic error.

Then open `http://<your-LAN-IP>:3000` on both devices. If macOS asks whether `node` may accept incoming
connections, allow it. A phone on a guest network or with "client isolation" cannot reach the Mac. This is plain HTTP on a trusted home network
only. `COOKIE_SECURE=false` is required because there is no TLS. Do not port-forward this to the
internet. The Docker database stays bound to `127.0.0.1`.

## 5. Backups and recovery

- **Supabase:** daily backups are included on paid plans; free projects have none. For your own
  copies, run regularly (from a trusted machine):
  `pg_dump --format=custom --no-owner "$DATABASE_URL" > golu-duel-$(date +%F).dump`
  Restore into an empty database with `pg_restore --no-owner --dbname "$DATABASE_URL" <file>`.
  Then run `npm run db:migrate`, which is a no-op if the dump is current.
- **Local Docker:** data lives in the named volume `golu_duel_pgdata`. It survives `docker compose
down` and restarts. It is deleted only by `docker compose down -v` or `docker volume rm`. Back up with
  `docker compose exec -T db pg_dump -U golu --format=custom golu_duel > local.dump`.
- Matches are persisted per round in a transaction. After a server crash, restarting the service and
  reconnecting restores every active match exactly where it was.

## 6. Account maintenance

| Task                                                    | Command                                                 |
| ------------------------------------------------------- | ------------------------------------------------------- |
| List accounts                                           | `npm run accounts -- list`                              |
| Rotate a password (also signs that user out everywhere) | `npm run accounts -- set-password`                      |
| Temporarily disable / re-enable an account              | `npm run accounts -- disable` / `enable`                |
| Change a display name                                   | `npm run accounts -- rename-display`                    |
| Replace an account in a slot                            | `npm run accounts -- provision` (asks for confirmation) |

In production use `npm run accounts:prod -- <command>` from the Render shell. Exactly two slots exist.
The database rejects a third account.

Rotate `SESSION_SECRET` by changing it in Render. Every session becomes invalid, and both players sign
in again.

## 7. Scaling note

v1 runs exactly one instance (D-015). Match locking uses an in-process mutex plus `SELECT … FOR UPDATE`.
Presence is held in memory. Running more than one instance would require a shared Socket.IO adapter
and presence store. Do not raise the instance count without that work.

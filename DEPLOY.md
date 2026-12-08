# Deploying SHADOWS for free

You can host the whole game on a free tier, with nothing running on your own devices. This guide assumes you
are working from a tablet and only have a browser.

## What the game needs from a host

| Need | Why |
|---|---|
| **One long-lived Node.js process** | Live rooms are held in that process's memory. Serverless / edge hosting that starts a new process per request will not work. |
| **HTTPS** | Required for installing the game as an app. Every host below provides it. |
| **A PostgreSQL connection string** (`DATABASE_URL`) | Stores profiles, match history and the leaderboard. The server creates its own tables the first time it needs them — there is no migration step. |

The database is **not** needed to play. If it is unreachable, matches run normally; only stats, history and the
leaderboard stop being recorded. (`DATABASE_URL` must still be set to *something* for the server to boot.)

---

## Option A: Render (free web service + free Postgres)

### 1. Put the code on GitHub

1. Create an empty repository at <https://github.com/new>.
2. Upload the project. On a tablet: download the source zip from the game's **Get the app** panel, unzip it,
   then in the repository use **Add file → Upload files** and select everything inside the `shadows` folder.
   (`node_modules` and `.next` are not in the zip and must not be uploaded.)

### 2. Create the database

1. Sign in at <https://render.com> with GitHub.
2. **New → Postgres**, choose the **Free** plan, create it.
3. When it is ready, copy its **Internal Database URL**.

### 3. Create the web service

1. **New → Web Service**, pick your repository.
2. Settings:
   * **Build command:** `npm install && npm run build`
   * **Start command:** `npm run start`
   * **Instance type:** Free
3. Environment variable: `DATABASE_URL` = the Internal Database URL from step 2.
4. Create the service. When the deploy finishes, open the `https://…onrender.com` address.

That is all. The tables are created automatically on first use.

### 4. Play, and install the app

Open your Render address, press **Enter the Night**, share the room code. To install: main menu →
**Get the app** → **Install SHADOWS** (or the browser's "Install app" / "Add to Home Screen").
Install from this permanent address.

### What Render's free plan actually gives you

Taken from <https://render.com/docs/free> (checked December 2026 — re-check before relying on it):

* **The web service sleeps after 15 minutes without traffic** and takes about a minute to wake on the next
  visit. Rooms live in memory, so a sleep ends any match in progress. Active matches keep it awake.
* **Render may restart a free service at any time**, which also ends matches in progress.
* **750 free instance hours per month** per workspace — enough for one service running all month.
* **0.1 CPU, 512 MB RAM, a single instance.**
* **No shell access and no one-off jobs** on free services — which is why the game creates its own tables.
* **The free Postgres database expires 30 days after creation**; 14 days later Render deletes it. When that
  happens the game keeps running but stops recording stats. To get stats back, create a new free database
  and update `DATABASE_URL`, or point `DATABASE_URL` at a Postgres from another provider.

### Will the free instance cope?

Measured on the development machine with scripted players (not on Render itself):

| Load | Server CPU | Data sent to each player |
|---|---|---|
| One full room: 12 moving players + 16 AI characters | about 16% of one CPU core | about 27 KB/s (≈ 8 MB per 5-minute match) |

Render's free instance has **0.1 of a core**, so expect it to be comfortable for a small group and to struggle
with a full 12-player room or several rooms at once. If matches feel laggy with many players, that is the
limit you have hit; the paid "Starter" instance (0.5 CPU) removes it and also stops the sleeping.

---

## Option B: any other Node host

Anything that can run `npm install && npm run build` then `npm run start` as **one persistent process**, with
a `DATABASE_URL` environment variable, will work (Fly.io, Railway, a small VPS…). Free allowances on those
change often; check their current terms rather than trusting this file.

Any PostgreSQL works for `DATABASE_URL`, including managed free tiers from other providers.

---

## About GitHub Pages + Cloudflare Workers

The original design sketch proposed GitHub Pages for the client and Cloudflare Workers + Durable Objects for the
realtime backend. **This build does not use that architecture**: it is a single Node server. Moving to
Cloudflare would mean running the authoritative engine inside a Durable Object and replacing the
Server-Sent-Events transport with WebSockets. The split is clean if you want to do it later — everything under
`src/game/` is shared by client and server, and `src/server/engine.ts` has no framework or database imports —
but it is real work that has not been done.

---

## Reference

| | |
|---|---|
| Environment variable | `DATABASE_URL` (required to boot; the database itself is optional at runtime) |
| Health / uptime probe | `GET /api/health` → `{"status":"ok","rooms":N,"db":true}`. Never waits more than 1.5 s on the database. |
| Schema | Created automatically (`src/db/bootstrap.ts`). To manage it by hand instead: `npx drizzle-kit push --dialect=postgresql --schema=./src/db/schema.ts --url="<connection string>"` |
| Room cleanup | Empty lobbies are removed after about a minute; finished matches 90 seconds after the results screen. |
| Updating the installed app | Deploy as usual. Installed copies pick up the new version the next time they are opened online. |

A note on keeping a free service awake with an uptime pinger: it works, but one always-on service uses
roughly all 750 monthly hours, so a second free service in the same workspace would push you over.

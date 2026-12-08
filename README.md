# SHADOWS

**A top-down multiplayer stealth, deception and social-deduction game. Everyone is hiding something.**

Up to 12 real players are locked inside **Ashgrove Manor** during a blackout. Each is secretly given a role,
three abilities and a private objective. Sixteen AI-controlled guests and guards wander the house and look
almost exactly like players. Guards investigate noise, cameras trip alarms, lights can be snuffed, doors can be
locked, picked, swiped or haunted — and every match re-rolls the whole thing.

---

## Quick start (local)

```bash
npm install
cp .env.example .env        # one line: DATABASE_URL=postgresql://...
npx drizzle-kit push        # create the tables (uses drizzle.config.json, local database)
npm run dev                 # http://localhost:3000
```

Open the site in two browser windows (or two devices), press **Enter the Night** in both and ready up.
To play with friends, press **Private room** and share the 5-character code or the invite link.
**Solo training** drops you straight into the manor alone with the AI guests and guards.

---

## Controls

The game works out which controls to show from **whatever you used last**, and both always stay live:

* touch the screen → the on-screen touch controls appear
* press a game key on a connected keyboard → the key bar appears instead

So a tablet with a keyboard attached switches back and forth by itself. You can lock either scheme in
**Settings → Controls** (Auto-detect / Touch / Keyboard), on the main menu or in a match.

| | Keyboard + mouse | Touch |
|---|---|---|
| Move | `WASD` / arrow keys | press and drag anywhere on the left side (the stick appears under your thumb) |
| Sprint | hold `Shift` | **Run** button (toggle) |
| Aim / face | move the mouse | tap the world |
| Interact | `E` | **Use** button, or tap the highlighted object |
| Abilities | `Space`, `Q`, `R` | three ability buttons |
| Flashlight | `F` | **Torch** button |
| Dossier / chat / settings | `Tab` / `Enter` / `Esc` | 📋 / 💬 / ⚙ buttons |

---

## Install as an app

SHADOWS is an installable web app (PWA): its own icon, fullscreen, no browser bars.

* Main menu → **Get the app** → **Install SHADOWS**
* or from the browser: Android Chrome `⋮ → Install app`; iPad/iPhone Safari `Share → Add to Home Screen`;
  desktop Chrome/Edge install icon in the address bar

Two things to know:

* Installing requires the site to be served over **HTTPS** (any real deployment is).
* It is an online game: matches run on the server, so the app needs a connection. Offline it shows a
  "lights are out" page. Install it from your permanent address, not from a temporary preview link.

The same menu panel offers **Download source (.zip)** — the clean project, built by
`python3 scripts/package_source.py`. Re-run that script before publishing if you want the download to match
your latest code, or delete `public/downloads/` if you would rather not offer it.

---

## The Nightfall Protocol (main mode)

| Role | Team | Wins by |
|---|---|---|
| 🕶️ **Infiltrator** | Infiltrators | Getting the Ashgrove Relic out of the Vault and off the grounds |
| 🔎 **Hunter** | Hunters | Marking and detaining intruders, or holding the house until dawn |
| 🌑 **Living Shadow** | Shadows | Making sure the Relic never leaves, and smothering the light |
| 🎭 **Impostor** | Solo | A secret objective, while wearing somebody else's badge |
| 🗝️ **Independent** | Solo | Whatever they personally came for |

Roles are assigned by the server each match, then one of 17 objective templates is dealt to each player
privately. Several can be satisfied in the same match, so a night can have multiple winners.

1. **Lobby** — customise your character, share the code, ready up. The host can set night length and visibility.
2. **Briefing** — a private dossier: role, cover identity, objective, win condition.
3. **The night** — a fixed timer of moving, hiding, deceiving, sabotaging, accusing; random world events.
4. **Dawn** — every role and objective is revealed, with who actually got what they wanted.

---

## How it is built

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, Tailwind 4 |
| Rendering | hand-written Canvas 2D renderer (`src/game/render.ts`): cached map layer, dynamic lighting, minimap |
| Simulation | server-authoritative engine (`src/server/engine.ts`) at 20 Hz |
| Transport | Server-Sent Events down (10 frames/s; lamps, doors, roster and chat are only re-sent when they change) + POST up (input is sent when it changes), with automatic polling fallback |
| Persistence | PostgreSQL via Drizzle ORM: profiles, room registry, match history, leaderboard |
| App shell | web manifest (`src/app/manifest.ts`), service worker (`public/sw.js`), icons (`public/icons/`) |

**Responsiveness.** Movement, facing and the torch are predicted locally and render on the next frame;
the server stays authoritative and corrects the client when they disagree (large errors snap, small ones are
absorbed through a deadband). Actions travel on a dedicated channel, so a button press never queues behind
movement on a slow connection.

**Fairness.** Clients only *request* movement and actions. The server decides position, collision, visibility,
noise, cooldowns, role permissions, objectives and victory. Roles and objectives are only ever serialised into
their owner's snapshot, and visibility is computed server-side, so a modified client cannot reveal what the
server has not sent. Input is rate-limited per player (45 requests/s) and chat is throttled.

**No shipped media.** Sprites are drawn with canvas paths and every sound is synthesised with WebAudio. The only
image files are the app icons, rendered from `public/icons/icon.svg`.

**Measured cost.** One full room (12 moving players + 16 AI characters) uses about 16% of one CPU core and
sends each player about 27 KB/s — roughly 8 MB per five-minute match. Measured with scripted players on the
development machine.

**Operational limit.** Live rooms are held in the memory of one Node process. Run a single long-lived instance;
a restart ends matches in progress. The database is optional at runtime: tables are created automatically, and
if the database is unreachable matches still run (only stats stop). See [DEPLOY.md](./DEPLOY.md).

---

## Project layout

```
src/game/            shared game data + client renderer
  map.ts             Ashgrove Manor: 64x48 tiles, 15 rooms, 32 doors, 44 lights, 45 furniture
                     pieces, 23 hiding spots, 20 interactables, 4 exit gates, shared collision
  roles.ts           5 roles, 15 abilities, 17 objective templates, cosmetics
  render.ts          canvas renderer
  types.ts           wire protocol
src/server/          authoritative backend
  engine.ts          movement, collision, line of sight, lighting, noise, NPC AI, cameras,
                     world events, abilities, objectives, victory
  rooms.ts           room registry, lobby, countdown, broadcast loop
  persist.ts         database writes (never block gameplay)
src/lib/             client state: identity + preferences stores, input-mode detection, audio
src/components/      game shell, HUD (touch + keyboard controls), lobby, briefing, results, menu
src/app/             pages (/ and /play), manifest, API routes
public/              service worker, offline page, icons, source download
scripts/             package_source.py
```

## Scripts

```bash
npm run dev          # develop
npm run build        # production build
npm run start        # production server
npm run lint         # eslint
npm run typecheck    # tsc --noEmit
```

`GET /api/health` returns `{status, game, rooms, db, time}` — use it as an uptime probe.

## Deploying

See **[DEPLOY.md](./DEPLOY.md)** for a beginner-friendly, tablet-friendly walkthrough on free tiers.


## Android APK

This repository includes an Android WebView app shell and a GitHub Actions workflow to build a sideloadable APK from a tablet. Follow [`ANDROID-APK-GUIDE.md`](ANDROID-APK-GUIDE.md). First deploy the web game and use its public HTTPS URL when running the workflow. The APK requires internet and does not host the multiplayer backend locally.

# Amorae

An app for two people: a question to answer each day, prayers, plans, goals,
and a shared story of what you have done together. It installs on a phone from
the browser.

- **`apps/web`**: Next.js 16, React 19, Tailwind 4. The browser only ever talks
  to this app, which passes requests on to the API and keeps the session in an
  httpOnly cookie. Installable, with offline support that keeps personal data
  out of the service worker's cache.
- **`apps/api`**: Go 1.26, one modular monolith on Postgres. Standard library
  router, pgx, goose migrations, structured logs, Prometheus metrics.
- **`apps/api/cmd/worker`**: decides which reminders are due and sends them.
- **`apps/jobs/question-writer`**: once a month, suggests new daily questions as
  a pull request. A person reads them before they go in.

## What's in it

| Part | What it does |
| --- | --- |
| Home | Today's question, what's coming up, and what is waiting for you |
| Daily question | Each answers in private. Neither sees the other's answer before giving their own, and you can guess what they said |
| Prayers | Shared prayer points, requests for each other, and a quiet screen to pray through them |
| Together | Plans and dates, goals, challenges, appreciation notes, anniversaries and birthdays |
| Our story | Memories, the journal, milestones, a timeline of it all, and a book of each year |
| Our season | A theme for the year, with its scripture and prayer points |
| New Year letters | Written in December, sealed until 1 January |
| Accounts | Pairing by invite code, password reset, signed-in devices, download or delete your data |

### Studio (on `feat/studio`, not released yet)

Make something for your partner and choose when it opens:

- **Surprises**: a card, letters and photos that open in chapters on the days
  you pick. Your partner can't see it before then.
- **Design a card**: three finished layouts to choose from, with words you can edit.
- **Create an image**: artwork to go in a card.
- **Flyers**: a headline, the day, the time, the place and who to answer, saved
  as an image you can send to anyone.

Studio is off until the API runs with `STUDIO_ENABLED=true`. How to turn it on
safely is in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md#turning-studio-on), and why
it is built this way is in [`docs/adr/0005-studio.md`](docs/adr/0005-studio.md).

### Help from AI

Optional, and the app works without it. It uses free plans only, never switches
to a paid one, and sends nothing until the person using it agrees. Anything that
reads what you have both written needs a yes from both of you. Designing a card
and creating an image also need `STUDIO_AI_ENABLED=true`. Providers, limits and
what is sent: [`docs/AI.md`](docs/AI.md).

## Quick start (everything in Docker)

```bash
docker compose up --build
```

Then open http://localhost:3000. The API is on http://localhost:8088 and
Postgres on `localhost:5434` (user, password and database are all `amorae`).

## Local development (apps native, database in Docker)

Prerequisites: Go 1.26+, Node 24+, Docker.

```bash
npm run db                                # Postgres on :5434
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
npm run migrate                           # apply migrations
npm run dev:api                           # http://localhost:8088
npm --prefix apps/web install
npm run dev:web                           # http://localhost:3000 (second terminal)
```

## Scripts

Root `package.json` scripts work the same on Windows, macOS and Linux:

| Script | Does |
| --- | --- |
| `npm run up` / `down` | Full stack in Docker |
| `npm run db` | Start only Postgres |
| `npm run migrate` / `migrate:down` / `migrate:status` | goose, over the embedded migrations |
| `npm run dev:api` / `dev:web` / `dev:worker` | Run an app natively |
| `npm run test:web` | Web tests |
| `npm run test:api` | Go tests. Repository tests run only when `AMORAE_TEST_DATABASE_URL` is set |
| `npm run check` | vet + test + lint + typecheck + build: what CI runs, minus Docker |
| `npm run lock:web` | Regenerate `apps/web/package-lock.json` **on Linux**, in Docker |

Putting it somewhere other than your laptop, for nothing:
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Why no notification arrived

Three things have to be true, and locally none of them is by default.

1. **Something has to be polling.** `dev:api` and `dev:web` do not start the
   worker; run `npm run dev:worker` beside them, or `npm run up`, which does.
   Nothing is queued in advance: the worker decides what is due on each tick,
   so with no worker running there is nothing to arrive late, there is nothing
   at all.
2. **A browser has to have subscribed.** The service worker is registered in
   production builds only; in development it is actively unregistered, because
   a live worker serves stale files over hot reload. No service worker means
   no push subscription, so `npm run dev:web` can never receive one however
   the switches are set. Use `npm run up`, or `npm --prefix apps/web run build
   && npm --prefix apps/web start`.
3. **VAPID keys have to be set.** Without them the worker still decides
   everything and logs what it would have sent, which is useful, and silent on the
   device.

None of this is about localhost. localhost is a secure origin, so service
workers and push work there exactly as they do over HTTPS.

Use `npm run lock:web` rather than `npm install` in `apps/web` when a
dependency changes. npm's lockfile is supposed to be cross-platform and for
this tree it isn't: installing on Windows or macOS writes a lock missing two
of `@tailwindcss/oxide-wasm32-wasi`'s bundled dependencies. `npm install`
never notices; `npm ci` does, so CI fails on Linux while everything looks
fine locally. The script generates the lock where CI installs it.

To run the database-backed tests locally (with `npm run db` up), give them a
database of their own, so they don't write into the one you use the app with:

```bash
docker compose exec db createdb -U amorae amorae_test
```

```bash
AMORAE_TEST_DATABASE_URL="postgres://amorae:amorae@localhost:5434/amorae_test?sslmode=disable" npm run test:api
```

```powershell
$env:AMORAE_TEST_DATABASE_URL = "postgres://amorae:amorae@localhost:5434/amorae_test?sslmode=disable"; npm run test:api
```

## Layout

```
apps/
  api/        Go API and worker: cmd/, internal/{app,config,platform,modules}, migrations/
  web/        Next.js: src/{app,features,lib,components}
  jobs/       question-writer, run by GitHub Actions
docs/
docker-compose.yml  db, migrate (one-shot), api, worker, web
.github/workflows/  CI, the nightly encrypted backup, the hourly tick, the question writer
```

| Read | For |
| --- | --- |
| [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How it fits together. Start here before adding code |
| [`API.md`](docs/API.md) | The HTTP contract |
| [`adr/`](docs/adr) | The decisions, and why |
| [`AI.md`](docs/AI.md) | AI providers, limits and privacy |
| [`DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Hosting it for nothing, backups, turning Studio on |
| [`BRAND.md`](docs/BRAND.md) | Colours, type and icons |
| [`requirements/`](docs/requirements/README.md) | What it must do, and how well |
| [`ROADMAP.md`](docs/ROADMAP.md) | The original order of work, from September 2026 |

## Configuration

Each app documents its variables in its own `.env.example`:

- [`apps/api/.env.example`](apps/api/.env.example): `DATABASE_URL`, `HTTP_ADDR`,
  `SESSION_TTL`, `BCRYPT_COST`, logging, and so on. The API refuses to start on
  invalid config.
- [`apps/web/.env.example`](apps/web/.env.example): `API_URL`, `COOKIE_SECURE`
  and `BFF_SECRET`, all read at runtime on the server, so one image can serve
  every environment.

## Before production

Some decisions are left to whoever hosts it. See
*Deliberately not included* in the architecture doc. At minimum:

- Set the same random `BFF_SECRET` (`openssl rand -hex 32`) on the API and the
  web app, so the auth rate limit counts per visitor. The compose file's value
  is for local development only.
- Run the web app behind a reverse proxy that sets `X-Forwarded-For` (every
  host does). See *Rate limiting* in the architecture doc for why.
- The rate limiter is in-memory. Before running more than one API replica,
  swap in a shared (Redis) limiter.
- Don't publish `METRICS_ADDR`. Scrape it from inside your network.
- Put real secrets in your platform's secret store, not in `.env` files.
- Terminate TLS in front of the web app and leave `COOKIE_SECURE` at its
  production default (`true`).

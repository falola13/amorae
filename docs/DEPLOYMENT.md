# Deploying Amorae for nothing

Written for the actual situation: two people, no revenue, and a hard budget of
zero. Everything below is chosen for that, and where zero costs you something
other than money it says so.

Prices and free-tier limits were checked on 2026-09-24 and drift constantly.
Check them again before committing to one.

## What has to run

Five things, and the fifth is what makes this harder than it looks.

| | What | Needs |
|---|---|---|
| 1 | **Postgres** | To survive restarts |
| 2 | **`/app/migrate`** | To run once, before the API, on each deploy |
| 3 | **`/app/api`** | To answer HTTP |
| 4 | **web** (Next.js) | To answer HTTP, server-side |
| 5 | **`/app/worker`** | **To tick every five minutes, forever** |

Free hosting is built around request and response. Most free tiers sleep a
service after some minutes of inactivity, and a sleeping worker sends nothing
— which is why "why did no notification arrive" is the question this document
exists to prevent. Every plan below is judged first on what it does about (5).

The good news: `Worker.Tick` is one idempotent pass. Every send is claimed by a
row before it goes out, so running it late, twice, or from two places at once
still sends each notification exactly once. That allows more freedom about
*how* it gets called than a stateful scheduler would.

> **Chosen for this deployment: [Option C](#option-c--split-across-managed-free-tiers-chosen).**
> A and B are kept below because they are better answers if the friction each
> describes turns out not to apply to you — and because C's costs (a cold
> start, a reminder up to five minutes late) are real ones you may tire of.

## Option A — one Always Free VM

Oracle Cloud's Always Free tier includes ARM (Ampere) instances that do not
expire and are not a trial. One of them runs this repository as it stands:

```
git clone … && cd amorae
cp .env.example .env     # fill in the secrets below
docker compose up -d --build
```

That is the whole deployment. `docker-compose.yml` already defines Postgres,
the one-shot migration, the API, the web app **and the worker** — so (5) stops
being a problem by being an ordinary long-running container.

**What it costs instead of money**

- Oracle asks for a card to verify the account. It is not charged on Always
  Free, but Nigerian cards are refused often enough that it is worth trying
  before planning around it.
- ARM capacity is frequently unavailable in popular regions. "Out of host
  capacity" on creation is common and can last days. The AMD micro instances
  are almost always available but have 1 GB of RAM, which is tight for
  Postgres plus three services — add swap, or split across the two micro
  instances you are allowed.
- You are the sysadmin: updates, TLS, backups. The next sections are that
  work.

**TLS is not optional** — service workers and push require HTTPS. Cheapest
path is Cloudflare in front: point the domain's nameservers at Cloudflare
(free), proxy the record, and it terminates TLS. Otherwise put Caddy on the
box and let it fetch a Let's Encrypt certificate.

**Before it is reachable from outside**, change the parts of
`docker-compose.yml` that were written for a laptop:

- `x-bff-secret` is a dev value in the file. Replace it with
  `openssl rand -hex 32`, supplied from the environment.
- Postgres has the password `amorae`. Change it. Keep its port bound to
  `127.0.0.1` — it should be reachable only by the other containers.
- `COOKIE_SECURE: "true"` on web, once TLS is in front.

## Option B — a machine you already own, plus a Cloudflare Tunnel

If there is any machine at home that can stay on — an old laptop, a Pi — this
is genuinely zero, with no signup, no card and no capacity lottery.

The same `docker compose up -d`, then a Cloudflare Tunnel (free) publishes it
at a real HTTPS hostname with no public IP, no static address and no port
opened on the router.

For two users this is a serious answer, not a hack. What you trade is uptime:
the app is up while that machine and your home internet are up. Given who is
using it, that may be perfectly fine.

## Option C — split across managed free tiers (chosen)

The most moving parts of the three, and the one that needed a code change.
That change is now made: `POST /internal/tick` runs one pass of the worker on
request, so nothing here has to stay awake.

| | Where | Note |
|---|---|---|
| web | **Vercel Hobby** | Free for personal projects, does not sleep. Set the project's root directory to `apps/web` |
| Postgres | **Neon** or **Supabase** free tier | `DATABASE_URL` needs `?sslmode=require` |
| API | a free container host | `apps/api/Dockerfile` builds it. These sleep on inactivity; the cron below keeps it awake |
| worker | **nothing** | It is the cron, calling the API |

### The order to do it in

1. **Postgres first**, because everything else needs its URL. Create the
   database, copy the connection string.

2. **Migrate, and use the direct endpoint to do it.** Nothing runs migrations
   for you here — that is `migrate`'s own container in compose, which this
   option does not use. Neon gives you two URLs and they differ by `-pooler`
   in the host; migrations want the direct one, and so does the API.

   An application with its own connection pool does not need a pooler as
   well. Through one, pgx's cached prepared statements collide as server
   connections are handed between clients — `prepared statement name is
   already in use`, intermittently, in production only.

   **Use the direct URL. The pooled one does not work.** An earlier note here
   said the code dropped to an uncached exec mode so that the pooled URL was
   "slow rather than broken". That was wrong, and believing it cost a second
   outage on 2026-09-25: the mode it drops to sends two protocol exchanges,
   and a transaction pooler may answer them from different servers, so a Bind
   arrives at a backend holding somebody else's statement — `bind message
   supplies 1 parameters, but prepared statement "" requires 3`. Session
   lookup is one of those queries, so every signed-in request failed.

   The API now warns at startup when it sees a pooler, because both times the
   first sign of this was a 500 rather than a line in a log. Making the pooled
   URL genuinely work is possible — single-exchange exec modes survive a
   pooler, and they can carry a uuid array once it is passed as strings — but
   it is not done, because the direct endpoint is the right answer for an
   application that already pools.

   From your laptop:

   ```
   cd apps/api && DATABASE_URL='postgres://…?sslmode=require' go run ./cmd/migrate up
   ```

   Repeat this on any deploy that adds a migration, *before* the new API goes
   live — or, better, do not rely on remembering.

   **Set `MIGRATE_ON_START=true` on the API.** Render deploys on push and runs
   nothing else, so the code arrives and the schema does not: the app goes
   live asking for a column that is not there and answers 500 until somebody
   notices. With the flag, the API applies what is pending before it serves,
   and refuses to start if it cannot — an instance that will not come up is a
   visible failure, and the one already running keeps serving.

   compose keeps migrations as their own container because running them
   in-process races when the API is scaled out. goose takes a session
   advisory lock, so more than one instance would serialise rather than
   corrupt anything — but a deploy that waits on another instance's migration
   is not what anybody planned. Set this only where one instance runs.

3. **The API.** Deploy `apps/api/Dockerfile`, command `/app/api`, root
   directory `apps/api`. It needs every secret in the table below,
   `APP_ENV=production`, and `TICK_SECRET`. Note the public URL it gets.

   You do not set a port. The API reads `PORT` when the platform injects one
   — Render, Railway, Fly and Heroku all do — and falls back to `HTTP_ADDR`
   everywhere else. A service that ignored `PORT` would bind where nothing is
   listening and be killed as unhealthy, which is a confusing way to learn
   this.

   `APP_URL` has to be the web app's address, which does not exist until
   step 4. Put the address you expect Vercel to give you, deploy, and correct
   it afterwards if it differs — it is only used to build the links inside
   emails, so nothing else waits on it.

4. **The web app** on Vercel, root directory `apps/web`. `API_URL` is that
   public API URL. `BFF_SECRET` must be character-for-character what the API
   has. `COOKIE_SECURE=true`. And `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, which Vercel
   supplies at build time — which is exactly when it is needed.

5. **The cron.** cron-job.org, free, every five minutes from 07:00 to 22:55
   in the couple's zone (minutes `*/5`, hours `7-22`, time zone
   `Africa/Lagos`):

   ```
   POST https://your-api-host/internal/tick
   Authorization: Bearer <TICK_SECRET>
   ```

   Not around the clock: every tick keeps the free Render instance awake, and
   one instance awake all month is 720–744 hours of the workspace's 750 free
   hours, which every service in it shares. Leaving the night alone lets the API
   sleep about eight hours a day. What it costs: reminders that fall due
   overnight arrive at 07:00, as does the anniversary's midnight message. Things
   the other one does at night (a letter, a cheers, a nudge) still arrive at
   once, since their request wakes the API and pokes the worker; and quiet hours
   hold most kinds overnight anyway.

   A GitHub Actions schedule works too if the repository is public. On a
   private one the monthly Actions minutes will not cover a five-minute cron,
   and GitHub's scheduler is unreliable to the minute anyway — which does not
   matter here, since a late tick sends the same notifications.

   **Its backup** is `.github/workflows/tick-backup.yml`, once an hour, for when
   cron-job.org has switched the job off. It needs two Actions secrets:
   `TICK_API_URL` (the public API URL, nothing after the host) and `TICK_SECRET`
   (the API's own). It keeps the API awake only if the job above is also running.
   GitHub pauses schedules in a public repository after 60 days without activity;
   turn it back on under Actions.

### What to expect from it

- **The first request after a quiet spell is slow.** A free API host sleeps;
  the five-minute cron mostly prevents that, but a cold start of thirty
  seconds or so is the price of the tier.
- **A reminder can be up to five minutes late.** "Ten minutes before" may
  arrive six minutes before. That is inherent to driving the worker from
  outside and is why the grace windows exist.
- **`{"status":"already running"}`** in the cron's log is not an error. A pass
  overran its five minutes and the next one declined to pile on.
- **`{"status":"still running"}`** is not one either. The pass took more than
  twenty seconds, so the server answered first and is finishing it.
- **cron-job.org switches a job off after 25 failures in a row**, two hours and
  a bit at this pace, and a run not answered in 30 seconds counts as one. Turn
  on its email for that, and re-enable the job there once the API answers.
  Until then nothing keeps the API awake, so the next person to open the app
  waits about a minute for it; the opening screen says so and keeps trying.
- **Watch the cron's own log** for a week. It is the only thing that will tell
  you the worker has stopped, and silence from a notification system looks
  exactly like having nothing to say.

## Keeping Neon asleep

Neon's free plan allows 100 compute-unit-hours a month, and compute suspends
after about five minutes with no activity. The five-minute cron used to query
the database on every tick, so compute never suspended: 24 hours a day at
0.25 CU is about 180 CU-hours a month, and the allowance was gone in two weeks.

Now `POST /internal/tick` only touches the database when something could be
due. The worker remembers when its last pass said the next thing is due (an
event reminder, a prayer reminder time, the 08:00 morning in each couple's
zone, the end of quiet hours), and a tick before then answers
`{"status":"nothing due","next":"..."}` without a query. A pass still runs on
the first tick after a restart, after any successful write through the API,
whenever the next-due time arrives, and at least every three hours as a cap on
how late anything unforeseen can be. The cron stays at every five minutes: it
also keeps the free API host awake, and a skipped tick costs no database time.
The connection pool closes idle connections after a minute, so it does not hold
compute open either.

Two settings make that hold:

- **Render's health check path must be `/healthz`**, not `/readyz`. `/readyz`
  pings the database, which wakes it every time the platform checks.
- **Fix Neon's compute at 0.25 CU** (minimum and maximum), so it cannot
  autoscale above that and burn the allowance faster while awake.

## The domain

**You do not need one.** Every option above gives an HTTPS hostname for free —
the host's own subdomain, or the tunnel's. Push, service workers and
installing the PWA all work on those. Buy a domain when you want it to look
like something, not to make it work.

When you do, cheapest in naira, from WhoGoHost with the currency set to NGN
(checked 2026-09-24):

| | Per year |
|---|---|
| **`.com.ng`** | **₦3,000** |
| `.site` | ₦4,500 |
| `.online` | ₦5,000 |
| `.ng` | ₦9,200 |
| `.com` | ₦14,999 |

`.com.ng` is the obvious one: a fifth of a `.com`, and it reads as Nigerian
rather than as a compromise. Qservers and Truehost are the other local
registrars worth a price check.

Whatever you buy, put it behind Cloudflare's free plan for TLS and DNS.

## Secrets it will not start without

`internal/config` refuses to boot in production without these, deliberately —
a missing key should stop a deploy rather than surface later as silence.

| | Where from |
|---|---|
| `DATABASE_URL` | Your Postgres |
| `APP_URL` | `https://…`, the real one. It signs the links in emails |
| `BFF_SECRET` | `openssl rand -hex 32`, the same value for api and web |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | You have these. The subject is a `mailto:` or `https:` URL |
| `RESEND_API_KEY` / `MAIL_FROM` | Resend's free tier. `MAIL_FROM` needs a domain verified with them |

And some it *will* start without, because the features behind them are optional:

| | Where from |
|---|---|
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Cloudinary's free tier, all three on its dashboard the moment you sign up. No card |
| `GROQ_API_KEY` | Groq's free tier. Turn on zero data retention first, under Data Controls on the account: it is a setting there, not something a request can ask for |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` | Cloudflare's free plan, both or neither. Needed for made pictures |
| `STUDIO_AI_ENABLED` | `true` turns on help with words, pictures and forms, for whoever agrees to it in the app. It needs migration 00053 |

The other AI providers, and what to check on each account: [AI.md](AI.md).

Leave the AI keys empty and "guess my answer" still plays in full: the guesses
open with the answers, and nothing offers to read them. The reading is a layer on
top, not the game. Nothing but the question, one answer and one guess ever leaves
the machine — no names, no ids, no dates, no other day.

Leave the Cloudinary three empty and the app runs with photos simply absent — the memory composer
offers no file picker and the photo endpoints answer `photos_unavailable`. That is
deliberate: a feature that needs a third party should degrade, not stop the boot.
Set them later and photos appear, with nothing else to change.

### Turning Studio on

`STUDIO_ENABLED` is off unless it is exactly `true`. In this order:

1. **Back up**, and check that the backup reads back.
2. **Run the migrations.** 00050 to 00053 only add tables. With any AI key set,
   00053 is needed even with Studio off: it holds who has agreed. Rolling them back
   drops everything made in Studio, so don't once there is real work in it.
3. **Deploy the API, then the web app**, with the flag still off. Nothing new
   shows anywhere.
4. **Set `STUDIO_ENABLED=true`** on the API and restart it.

To back out, set it to anything else. Making and scheduling stop, and what was
already scheduled still opens. Keep the tables and the web app as they are.

Photographs use the same Cloudinary three as the rest of the app, as private
files that the API streams itself, so they count against the API host's
bandwidth as well as Cloudinary's storage. A surprise holds up to 30 photos and
a person up to 100 MB. Look at what your plans have left before relying on
them. Without the keys Studio works with words alone.

Files left behind by deleted work are removed on the worker's ordinary run or
the cron tick. `amorae_studio_asset_cleanup_errors_total` going up means the
provider is refusing, and each file is tried again later with a longer wait.

**The one that will not shout at you.** `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is
inlined into the browser bundle when the web image is *built*, not read when
it runs — so setting it only on the running container is too late and it is
simply absent. The app then asks for notification permission, is granted it,
and never subscribes anybody. `docker-compose.yml` now passes it as a build
argument from `VAPID_PUBLIC_KEY`, so exporting that before
`docker compose build` handles it. Anywhere else, remember it.

## If one platform never delivers

Worth knowing because it cost an evening, and because the symptom is so easily
misread as "my phone is broken".

Push services disagree about how strictly to check a VAPID signature. Google's
barely looks; Apple's validates the JWT properly. So a signature that is
subtly wrong delivers perfectly to every Android and every Chrome, and is
refused by every Apple device with `403 Forbidden` — which reads exactly like
a device problem and is not one.

The worker names the service in the log now, so this is visible:

```
"a device did not take the notification" service=apple kind=event_reminder error="push service answered 403 Forbidden"
```

`service=apple` failing while `fcm` succeeds, from one key pair on one tick,
means the signature and not the devices. Check the JWT's `sub` claim first —
that is what was wrong here, and `internal/platform/push` has the detail.

Two things that are *not* the cause, both worth eliminating before chasing it:

- **The key pair.** A public key that is genuinely derived from the private
  one is easy to verify and was correct all along.
- **Apple's Home Screen rule.** On iPhone, web push only reaches a site
  installed to the Home Screen and opened from that icon — real, but it stops
  a subscription being *created*, so it cannot explain a subscription that
  exists and is refused.

## Backups

The point of this app is that it is a record. In October 2026 the Neon
project ran out of its monthly compute and was hours from refusing every
query; the data was copied out with `pg_dump` while it still answered. Don't
depend on that window again.

**Nightly, automatically.** `.github/workflows/backup.yml` dumps the
production database at 02:17 UTC, checks the dump reads back, encrypts it
with a passphrase, and keeps it as a workflow artifact for 30 days. It needs
two repository secrets (Settings → Secrets and variables → Actions):

- `BACKUP_DATABASE_URL` — the **direct** connection string (no `-pooler`),
  with `?sslmode=require`.
- `BACKUP_PASSPHRASE` — long and random, kept in a password manager. The
  repository is public and so are its artifacts; the encryption is the only
  thing between them and anyone. Lose the passphrase and the backups are
  unreadable — to you as well.

GitHub emails the repository owner when a scheduled run fails. It also
**pauses scheduled workflows on a public repository after 60 days without a
commit** — re-enable it from the Actions tab if that happens. Run one by hand
any time: Actions → Nightly backup → Run workflow, or
`gh workflow run backup.yml`.

**Restoring.** Download the night you want, decrypt, and load it:

```
gh run download --name amorae-2026-10-17 --dir backup
gpg --decrypt backup/amorae-2026-10-17.dump.gpg > amorae.dump
docker run --rm -e TARGET -v "$PWD:/out" postgres:18-alpine \
  sh -c 'pg_restore --no-owner --no-acl --clean --if-exists -d "$TARGET" /out/amorae.dump'
```

with `TARGET` set to the database to restore into.

On Windows (PowerShell), use the `gpg` that ships with Git rather than
installing one in a container — antivirus HTTPS scanning (Avast's, here)
breaks downloads inside containers — and give it the passphrase as a file:
piped from PowerShell it gains a trailing carriage return and fails with
"Bad session key". `-o`, not `>`, which would mangle the binary file.

```
$pp = Read-Host "Backup passphrase" -AsSecureString
$f = New-TemporaryFile; [IO.File]::WriteAllText($f, [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pp)))
& "C:\Program Files\Git\usr\bin\gpg.exe" --batch --yes --pinentry-mode loopback --passphrase-file "$f" -o backup\amorae.dump -d backup\amorae-2026-10-17.dump.gpg; Remove-Item $f
``` `--clean` replaces what
is there; to inspect instead, restore into a throwaway database (a new Neon
branch, or the local compose `db`) first. `pg_restore --list amorae.dump`
shows what a dump holds without restoring anything.

Untested backups are not backups: restore one into a throwaway database once,
so you know the commands work before you need them in a hurry.

On a single machine (Option A or B), the same thing by hand:

```
docker compose exec -T db pg_dump -U amorae amorae | gzip > amorae-$(date +%F).sql.gz
```

## What will eventually cost money

Not soon, and not for two people, but so it is not a surprise:

- **Photos** are on Cloudinary's free tier, which two people will not exhaust
  for years — it is measured in monthly credits covering storage, transformation
  and delivery together. Browsers upload straight to Cloudinary, so photos cost
  the API host nothing and do not count against Vercel's bandwidth either.
- **Email** beyond Resend's free allowance, which is far past what two
  accounts send.
- **Postgres beyond a free tier**, on Option C. On A or B it is a file on your
  own disk.

If zero ever costs more in evenings than it saves in money, the honest
alternative is a small VPS. Hetzner's cheapest is a few euros a month and
removes the capacity lottery, the ARM availability and the tunnel in one go.

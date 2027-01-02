# API contract (v1)

The Go API is the source of truth. `apps/web/src/lib/api/types.ts` mirrors the
shapes below. Change both in the same PR.

## Conventions

- Base URL: `http://localhost:8088` in development.
- JSON in and out. Request bodies are capped at 1 MiB, and unknown fields are rejected.
- Timestamps are RFC 3339, UTC.
- IDs are UUIDv7 strings.
- Every response carries an `X-Request-ID` header. Send your own (≤128 chars,
  `[A-Za-z0-9-_.]`) to correlate logs across services.
- Authenticated endpoints take `Authorization: Bearer <token>`.

### Success envelope

```json
{ "data": { } }
```

### Error envelope

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Some fields are invalid.",
    "fields": { "email": "Enter a valid email address." },
    "request_id": "0f9c…"
  }
}
```

`code` is stable and meant for programs to branch on. `message` and `fields`
are safe to show to users. Internal details are never included. A 500 always
reads `internal_error` / "Something went wrong. Please try again.", and you look
it up in the logs by `request_id`.

| Status | When |
| --- | --- |
| 400 | `invalid_json`, `validation_failed` |
| 401 | `unauthenticated`, `invalid_credentials` |
| 403 | `forbidden` |
| 404 | `*_not_found` |
| 409 | `email_taken` (and future conflicts) |
| 429 | `rate_limited`, with a `Retry-After` header in seconds |
| 500 | `internal_error` |

### Rate limits

| Scope | Limit |
| --- | --- |
| All `/v1/auth/*` endpoints | 20 requests per client IP per minute |
| `POST /v1/auth/login` | 10 attempts per email per 15 minutes, counted whether or not the account exists |
| `POST /v1/auth/password/forgot` | 10 requests per email per 15 minutes |
| Password and account changes that ask for the current password | 10 attempts per account per 15 minutes, shared between email change, password change and deletion |
| Changes under `/v1/couples/*` | 60 requests per client IP per minute |
| Reads under `/v1/couples/*` | 600 requests per client IP per minute |
| `POST /v1/couples/join` | 10 attempts per account per 15 minutes |

Clients should wait `Retry-After` seconds before trying again. The message is
the same for every limit, so a 429 never reveals whether an account exists.

## Types

```ts
interface User {
  id: string;
  email: string;
  display_name: string;
  timezone: string;   // IANA zone, e.g. "Africa/Lagos"; "UTC" for new accounts
  created_at: string;
  updated_at: string;
  birthday: null | { month: number; day: number; year: number | null }; // year is optional
  photo_url?: string; // signed, unguessable, versioned; absent when there is no photo
}

interface AuthResult {
  token: string;      // opaque; send as a Bearer token
  expires_at: string;
  user: User;
}
```

## Endpoints

### `POST /v1/auth/register`

```json
{
  "email": "ada@example.com",
  "password": "correct horse",
  "display_name": "Ada",
  "age_confirmed": true,
  "accepted_terms": true,
  "faith_consent": false
}
```

- `201` → `{ "data": AuthResult }`
- `400 validation_failed`: `fields` may contain `email`, `password`, `display_name`,
  `age_confirmed`, `accepted_terms`

`age_confirmed` and `accepted_terms` must be `true`. Each sign-up records one consent
row per kind (`age_18`, `terms`, `privacy`, and `faith_content` only when
`faith_consent` is true), with the policy version taken from server config, never
from the request.
- `409 email_taken`
- `429 rate_limited`: see *Rate limits*

Rules: the email is trimmed, lower-cased and must be a bare address. The password is
at least 10 characters (Unicode characters, so an emoji counts as one) and at most
72 bytes (bcrypt's limit; accents and emoji take 2–4 bytes). The web app applies the
identical rule. The display name is trimmed and 1–50 characters.

### `POST /v1/auth/login`

```json
{ "email": "ada@example.com", "password": "correct horse" }
```

- `200` → `{ "data": AuthResult }`
- `401 invalid_credentials`: identical for unknown email and wrong password
- `429 rate_limited`: see *Rate limits*

### `POST /v1/auth/logout` (auth)

- `204`. Idempotent: logging out an already-dead session also returns 204.

### `GET /v1/users/me` (auth)

- `200` → `{ "data": User }`
- `401 unauthenticated`

### `PATCH /v1/users/me` (auth)

```json
{ "display_name": "Ada L.", "timezone": "Africa/Lagos", "birthday": { "month": 9, "day": 30, "year": 1990 } }
```

- `200` → `{ "data": User }`
- `400 validation_failed`: `fields` may contain `display_name`, `timezone`, `birthday`
- `timezone` is optional (omit or `""` to leave it unchanged) and must be an IANA zone name.
- `birthday` follows the usual absent/null/value rule: omit the key to leave it unchanged, send
  `"birthday": null` to clear it, or send `{ "month", "day", "year"? }` to set it. `year` is
  optional — a birthday can be kept without saying which year. `month`/`day` must form a real
  calendar date (year 2000 stands in when no year is given, so Feb 29 is always allowed); a given
  `year` must be between 1900 and this year and the resulting date must not be in the future.
  Either problem is `fields.birthday`, worded `"That isn’t a date."` or `"That’s in the future."`.
- `email` is **not** accepted here (it's rejected as an unknown field): use the endpoint below.

### `POST /v1/users/me/photo/ticket` (auth)

A signature for uploading one photo **directly to Cloudinary**, so no image byte passes
through this API — same shape and reasoning as memories' photo ticket, scoped to the
caller's own profile picture instead of a memory.

- `200` → `{ "data": { "upload_url": string, "fields": { [key: string]: string } } }`.
  Post the file to `upload_url` as multipart with every pair in `fields` plus `file`,
  changing nothing, since the signature covers exactly those values. The server chose the
  asset's name, so the client cannot decide where a file lands.
- `400 photos_unavailable` when Cloudinary is not configured on this server
- `401 unauthenticated`

### `PUT /v1/users/me/photo` (auth)

Tell the profile that the upload finished. No body — the server already knows the only
name the file can have.

- `200` → `{ "data": User }`, now with `photo_url` set
- `400 photos_unavailable`
- `401 unauthenticated`

### `DELETE /v1/users/me/photo` (auth)

Take the photo off the profile and delete the file at Cloudinary. The deletion happens
first: if Cloudinary refuses, nothing here changes and the error says so, rather than
reporting a picture gone while it is still stored. Idempotent.

- `200` → `{ "data": User }`, `photo_url` now absent
- `400 photos_unavailable`
- `401 unauthenticated`

### `PUT /v1/users/me/email` (auth)

Changing the email changes what the account logs in with, so it needs the current
password: a session left open on someone else's device isn't enough to take the
account over.

```json
{ "email": "ada.new@example.com", "current_password": "correct horse battery" }
```

- `200` → `{ "data": User }`
- `400 validation_failed`: `fields.email`, or `fields.current_password` when it's missing
  or wrong. A wrong password is a 400 field error, never a 401, because clients treat
  401 as "session expired".
- `409 email_taken`
- `429 rate_limited`: shares the per-account limit with login, so the password can't be
  guessed here either. Also subject to the per-IP limit on auth routes.

### `GET /v1/sessions` (auth)

Your own live sessions, newest first — for "where you're signed in". It carries
no token hash, no raw user agent and no IP: `device` is a coarse label the API
builds from the user agent ("Safari on iPhone"), and nothing here says anything
about your partner's devices.

```ts
interface SessionInfo {
  current: boolean;      // the session making this request
  device: string;        // "Chrome on Windows", or "Unknown device"
  created_at: string;
  last_used_at?: string; // absent until the session is used again after sign-in
  expires_at: string;
}
```

- `200` → `{ "data": SessionInfo[] }`. Expired sessions are left out.
- `401 unauthenticated`

`last_used_at` is written at most once an hour per session, so it is a
recognition aid, not an audit trail.

### `DELETE /v1/sessions/others` (auth)

Ends every other session for this account. The session making the request
survives: someone securing their account from the phone in their hand should
not be signed out by it.

- `200` → `{ "data": { "signed_out": 2 } }`
- `401 unauthenticated`

### `PUT /v1/users/me/password` (auth)

```json
{ "current_password": "correct horse", "new_password": "correct horse battery" }
```

- `204`. Every other session is ended; the one making the request survives.
- `400 validation_failed`: `fields.new_password` (same rule as sign-up), or
  `fields.current_password` when it is missing or wrong
- `429 rate_limited`

### `DELETE /v1/users/me` (auth)

```json
{ "confirm": "delete", "current_password": "correct horse" }
```

- `204`. The user, their sessions and their couple membership are deleted, their profile
  photo destroyed at Cloudinary with them (best-effort — a Cloudinary hiccup never blocks
  deleting the account). A partner keeps their account and the couple.
- `400 invalid_json` when there is no body
- `400 validation_failed`: `fields.confirm` unless it is the word `delete` (any case,
  surrounding spaces ignored), or `fields.current_password` when it is missing or wrong
- `429 rate_limited`

### `POST /v1/auth/password/forgot`

```json
{ "email": "ada@example.com" }
```

- `204` whether or not the email has an account, so the answer never reveals which
  emails exist. For a known email, a link to `APP_URL/reset?token=…` is sent. It
  works once, for one hour.
- `429 rate_limited`

### `POST /v1/auth/password/reset`

```json
{ "token": "…", "new_password": "correct horse battery" }
```

- `204`. Every session for the account is ended, including any on this device.
- `400 validation_failed`: `fields.token` when the link is unknown, expired or used;
  `fields.new_password` for the password rule

### `GET /v1/users/me/export` (auth)

A JSON file (`Content-Disposition: attachment; filename="amorae-export.json"`) inside the
usual envelope:

```ts
{
  exported_at: string;
  user: User;
  consents: { kind: string; policy_version: string; created_at: string }[];
  couple: null | {
    id: string; name: string; started_on?: string; created_at: string;
    members: { display_name: string; role: string; you: boolean }[]; // never a partner's email
    invite_code: string;
  };
}
```

### Couples (auth)

`Couple` is flat: `id`, `name`, `me` (a `User` plus your own `role`), `partner` (null until
joined; `{ id, display_name, role, photo_url? }` — never their email), `invite_code` (only
while a usable code exists and the couple has one member), `started_on`, `timezone`,
`onboarding` flags. `me.photo_url` and `partner.photo_url` are generated the same way as
`User.photo_url`, so each of you sees the other's picture without either seeing anything
else about their account. A `Couple` is always a live one; a couple that has ended is a
different shape, `EndedCouple` (below).

An authenticated write may carry an **`Idempotency-Key`** header. The API stores the reply
against it, so the same key sent twice replays the first answer rather than doing the work again —
which is what lets the offline queue retry a create without risking a second row (FR-PWA-009).
Keys are per person, valid for seven days, and refused if reused on a different endpoint. A
replayed response carries `Idempotent-Replay: true`. Reads and requests without the header are
untouched.

| Endpoint | Notes |
| --- | --- |
| `GET /v1/couples/me` | 200 `Couple`; 404 when you are not in a couple |
| `POST /v1/couples` | 201 `Couple`; creates the couple with the caller as first member and a fresh invite code. 409 `already_paired` when the caller is already in a couple |
| `POST /v1/couples/invite` | 200 `Couple` with a new code. The old pending code is revoked at once. 409 `couple_full` once both have joined |
| `POST /v1/couples/join` `{ code }` | 200 `Couple`, now with `partner` filled in. `code` is case- and dash-insensitive (`abc-123` = `ABC123`). 400 `validation_failed` with `fields.code` when it is empty; 400 `invite_invalid` (unknown, or your own code), `invite_expired`, `invite_used` or `invite_revoked`, each with the message also in `fields.code`; 409 `couple_full` when the couple already has two members; 409 `already_paired` when the caller is already in a couple; 429 after 10 attempts in 15 minutes |
| `PATCH /v1/couples/me` `{ name?, relationship_start_date?, timezone? }` | 200 `Couple`; dates are `YYYY-MM-DD`. `timezone` is the **couple's** — an IANA name deciding when the prayer week turns over, changeable by either partner and shared by both (DEC-27). Not the same as `me.timezone`, which is when that person's reminders fire. 400 `validation_failed` with `fields.timezone` for an unknown zone |
| `PATCH /v1/couples/role` `{ role }` | 200 `Couple`; sets the caller's own label, 1–32 characters |
| `PATCH /v1/couples/me/onboarding` | `{ couple?, install?, notifications? }`; 200 `Couple`. `install` and `notifications` are stored per person; `couple` is accepted but derived from membership, so it is always `true` in the response |
| `DELETE /v1/couples/me` | 200 `EndedCouple[]`. Leaving **ends the couple for both partners** — it does not remove one of them and leave the other holding the shared history (FR-PAIR-008). Afterwards neither is in a couple. 404 `couple_not_found` when you are in none |
| `GET /v1/couples/archived` | 200 `EndedCouple[]` — the couples you used to be in whose 30-day window is still open. Usually empty |

#### After a couple has ended

`EndedCouple` is `id`, `name`, `people` (both members, display name and role — no emails),
`started_on`, `dissolved_at` and `read_only_until`. There is nothing to act on: no invite code,
no onboarding, no writes.

Leaving ends both memberships and marks the couple. For 30 days it stays readable through
`GET /v1/couples/archived` and is included in `GET /v1/users/me/export` under `ended_couples`;
then the couple row is deleted, taking memberships, invitations and every couple-owned table
with it. Each person's own account and profile are untouched.

| After leaving | |
| --- | --- |
| `GET /v1/couples/me` | 404 `couple_not_found` — you are in no couple |
| `POST /v1/couples`, `POST /v1/couples/join` | Work normally. Ending a space does not cost you the app (Q-24): you can start a new one immediately, and the old one stays readable alongside it |
| `GET /v1/couples/archived` | The ended couple, until `read_only_until` |
| `GET /v1/users/me/export` | Includes it under `ended_couples`, with `dissolved_at` and `read_only_until` |
| Any invite code for it | Revoked at the moment it ends, and refused even if a row somehow stayed pending |
| After `read_only_until` | Gone from both the archive and the export |

Read access is bounded by the window in the query itself, not by the sweep having run, so a
sweeper that stops cannot turn 30 days into forever. The sweep is hourly, so rows can outlive
`read_only_until` by up to an hour before they are deleted.

## Operational endpoints (no envelope)

| Endpoint | Purpose |
| --- | --- |
| `GET /healthz` | Liveness. `200 {"status":"ok"}` whenever the process can serve. |
| `GET /readyz` | Readiness. `200 {"status":"ready"}`, or `503 {"status":"unavailable"}` if Postgres is unreachable. |
| `GET /metrics` | Prometheus metrics, served on a **separate listener** (`METRICS_ADDR`, default `127.0.0.1:9090`), never on the API port. |

## Planned endpoints (not built yet)

Nothing serves these yet. They are the contract the screens were built
against, and `apps/web/src/lib/api/types.ts` has the shapes. Until a Go module
lands, the router answers with a bare 404 and the screen shows "Not available
yet" rather than an error. Treat the shapes as a starting point, not a
commitment: when a module is built differently, change it here and in
`types.ts` in the same pull request. Every resource is scoped to the caller's
couple; a request for another couple's resource is a 404, never a 403, so ids
do not leak.

### Prayers

| Endpoint | Notes |
| --- | --- |
| `GET /v1/prayers/current` | `PrayerWeek` for this couple's current week, which runs Sunday to Saturday **in the couple's timezone** (DEC-27). The week is created on first read if it does not exist — safe because `UNIQUE (couple_id, week_start)` makes a second creator lose harmlessly, which is the same property that will let the scheduler pre-warm it later. 409 `waiting_for_partner` while a couple has only one member: a week needs two people to have a setter |
| `GET /v1/prayers/history` | past weeks, newest first |
| `GET /v1/prayers/weeks/:id` | |
| `PUT /v1/prayers/current/points` `{ points: PrayerPoint[] }` | Either partner (DEC-33) may edit or delete any point at any time, whether or not the other partner has already prayed it; the app confirms before sending a delete. ≤10 points; the order of the array is the order, and each point's `position` is ignored on the way in. Points are matched by `id` and kept, so reordering does not discard what has been prayed on them; a point left out is deleted, and its completions with it. An `id` the week does not already own is treated as a new point — the server chooses primary keys. `weekdays` is optional per point — see below |
| `POST /v1/prayers/current/publish` | Either partner (DEC-33). Publishing an already-published week is a no-op, and does not move `published_at` or `published_by`. Either partner may still edit after publishing — fixing a typo is not a betrayal — until the other partner prays any of it |
| `POST` / `DELETE /v1/prayers/points/:id/complete` | Marks, or unmarks, the caller's own prayer **for today** — a couple prays the week's points every day, not once and done (DEC-33). Today is the couple-local date; only a point actually scheduled for today, in the current week, can be marked, otherwise 409 `not_for_today`. 409 `prayer_not_shared` on a draft week. The other partner's progress is untouched |
| `PATCH /v1/prayers/weeks/:id/reflection` `{ reflection }` | the caller's reflection |
| `PUT` / `DELETE /v1/prayers/points/:id/answered` `{ note }` | Marks a prayer answered, or takes the mark back. Either partner may — a prayer belongs to them both, and the one who notices is not always the one who wrote it down. Deliberately **not** limited to the current week: prayers are answered months later, and an endpoint that only worked for seven days would miss most of what it exists to catch. `note` is optional; `PUT` twice is an edit of the note, not a second answer, and does not move `answered_at`. 409 `prayer_not_shared` on a draft |
| `GET /v1/prayers/answered` | Every answered prayer, newest answer first, each with the week it came from. Note what is absent: there is no way to ask for the prayers that were *not* answered, and no count of them — see FR-PRAY-012 |

`PrayerWeek.status` is `draft` (still being written) or `published`. A draft
is visible to both partners now, not just the setter — either may step in
and write or publish it (DEC-33); `setter_id` still names whose turn it is
(it decides `KindNewWeek` and reads as a label), it just no longer gates who
may act. `week_end` is `week_start` plus six days and is computed, never
stored. A point's text is `text` in JSON and `body` in the database; the DTO
is where those two names meet.

A point's `weekdays` is `number[]`, `0`=Sunday .. `6`=Saturday, sorted and
deduplicated; empty or absent means every day, so a point that runs all week
never has to say so. Stored as a bitmask (`prayer_points.weekdays`); which
weekday a date is is the couple-local weekday, and the week itself still
runs Sunday→Saturday (`StartOfWeek`).

`PrayerWeek.my_completed`/`partner_completed` mean different things
depending which week this is: for the **current** week, they are today's
completions only (couple-local), and reset the next day; for any **other**
week (history), they are every point completed on **any** day of that week.
`today` is `YYYY-MM-DD`, couple-local, and present only on the current week
— absent everywhere else, since a history week has no "today" of its own.
`days` is always seven entries, Sunday through Saturday, each
`{ date, points, mine, partner }`: `points` is which point ids were
scheduled that day, `mine`/`partner` which of those the caller/the other
partner actually prayed that day.

### Together

| Endpoint | Notes |
| --- | --- |
| `GET`, `POST /v1/events` · `GET`, `PATCH /v1/events/:id` | `Event` belongs to the couple; both partners always **see** every event (DEC-16). `kind` is `together` (the default — either partner may edit it, as before) or `mine` (its creator only — everyone else's write is a 404, same as another couple's event entirely). Only the creator may change `kind` on an existing event; anyone else sending one is 400 `validation_failed` with `fields.kind`, except on an event from before `kind` existed, which has no creator on record and so is open to either. `created_by` is the id of whoever made it, or `null` on anything that predates it. A PATCH field that is absent is left alone and `""` clears it; `checklist` is sent whole, so the order is the order and an item left out is removed. Another couple's event is 404 (DEC-19). `reminders` is a list of up to three, in the order given, each one of the phrases `"at the time"`, `"10 minutes before"`, `"30 minutes before"`, `"1 hour before"`, `"2 hours before"`, `"the morning of"`, `"1 day before"` (or another `"<n> minutes/hours/days before"`), or a set clock time on the event's day, `"at HH:MM"` (24h) — which works with or without a `start_time`, useful through a long or all-day event. Phrases are read case-insensitively and stored lowercased; blank entries are dropped. More than three, a phrase that isn't one of these, `"at 25:00"`, or the same one twice is 400 `validation_failed` with `fields.reminders`. On the wire it is always an array (`[]` for none) — it replaces the single `reminder` string this endpoint used to carry — and on PATCH absent leaves the list alone while `[]` clears it. The worker reads each into a send time in the couple's timezone (FR-NOTF-007). `didnt_happen` is `true` when the couple has said an event did not happen; it and `done` are never both `true` (see `PUT /v1/events/:id/outcome`) |
| `DELETE /v1/events/:id` | 204. A `together` event: either partner, removed for both, checklist included. A `mine` event: its creator only; anyone else's attempt is 404 |
| `POST` / `DELETE /v1/events/:id/complete` | Same ownership rule as `DELETE`: open to either partner on `together`, to the creator only on `mine` |
| `PUT /v1/events/:id/outcome` `{ outcome }` | 200 `Event`. `outcome` is `"happened"` (`done: true, didnt_happen: false`), `"didnt_happen"` (`done: false, didnt_happen: true`) or `"none"` (both `false`); anything else is 400 `validation_failed` with `fields.outcome`. Idempotent. Same ownership rule as `DELETE`. `POST /complete` is `"happened"` and `DELETE /complete` is `"none"`, both still working. Once either is set the event is no longer reminded about and no longer asked "how was it?" |
| `PATCH /v1/events/:id/checklist/:item` `{ done }` | Same ownership rule as `DELETE` |
| `GET`, `POST /v1/goals` · `GET /v1/goals/:id` | `unit` is `naira` or `count`; amounts are whole units, never a float. A goal has **no** running total field: it is the sum of `progress[].amount`, so a client that adds it up can never disagree with one that was told (BR-GOAL-01). Another couple's goal is 404 (DEC-19) |
| `PATCH /v1/goals/:id` | 200 `Goal`. Either partner may edit any field or set `done`; an absent field is left alone |
| `POST /v1/goals/:id/progress` `{ amount }` | Appends an entry carrying the caller's `user_id` and today's date. A negative amount is allowed — a correction is how a wrong number is fixed, and deleting the entry would lose that it happened. Zero is 400 |
| `GET /v1/challenges/templates` | The library: `[{ key, title, blurb, days, season, category }]`. `season` is `""`, `advent` or `lent`; `category` is `connection`, `faith`, `service` or `season`. Keys: `seven-days-of-noticing`, `seven-days-of-praying-together`, `fourteen-days-of-small-things`, `seven-days-of-gratitude`, `seven-days-of-serving-each-other`, `fourteen-days-in-the-psalms`, `ten-conversations`, `advent` (24 days), `lent` (40 days) |
| `POST /v1/challenges` `{ template }`, `{ custom: { title, prompts } }` or `{ again }`, plus optional `kind` and `started_on` | 201 `Challenge`. Either one of the library's `key`s, or the couple's own: `title` up to 80 characters, 3 to 100 `prompts` of up to 200 characters each (a habit is one line repeated — the client sends it that many times), none empty after trimming — stored with `template: "custom"`. Sending both is 400 `validation_failed` on `template`. Field errors are keyed `custom.title` and `custom.prompts`. `created_by` records who started it, for either kind. `kind` is `together` (the default) or `mine` (just me; anything else is 400 `validation_failed` on `kind`). `started_on` is a `YYYY-MM-DD` from the couple's today to 60 days ahead (default today; otherwise 400 `validation_failed` on `started_on`, "Pick a day from today to two months ahead."); until it comes the challenge has `today_n: 0` and `starts_in` > 0, no day is open (a mark is 409 `day_not_open`), and it sends no reminder. `again` is the id of any of the couple's earlier challenges, mutually exclusive with `template` and `custom` (400 `validation_failed` on `again`): it starts a new one copying that one's title, template and *current* plan (day texts as edited), with no marks; its kind is `mine` only when the caller made the original as a `mine` one (an explicit `kind` overrides), otherwise `together`. A malformed or unknown id is 404 `challenge_not_found`. A person may be in at most three *active* challenges, counting shared ones and their **own** `mine` ones (their partner's `mine` ones do not count, and a scheduled one counts): a fourth is 409 `too_many_challenges`, and so is a shared one when the partner is already in three — "`<partner name>` already has three going.". A library challenge cannot be running twice for the same person (a shared one counts for both of them, so a shared one and either partner's own of the same key conflict; each partner's own of the same key do not): 409 `challenge_already_running`; one the couple wrote — `custom` — can be run again alongside another. An unknown key is 400 `challenge_unknown`. The other partner is sent a `challenge_started` push (see Notifications) |
| `GET /v1/challenges/active` | Every challenge the couple has going, oldest started first: `[Challenge]` (`[]` when nothing is). |
| `GET /v1/challenges/current` | Alias for older clients, from when a couple had one challenge: the most recently started active `Challenge`, or 404 `challenge_not_found` — the answer for a couple with nothing going (including one who has just finished), not a failure. A `Challenge` is `{ id, template, title, status, kind, started_on, ended_at, today_n, starts_in, can_edit, created_by, reflection?, partner_reflection?, days }`: `status` is `active`, `finished` or `ended`; `kind` is `together` or `mine`; `ended_at` is an RFC3339 instant or `null`; `today_n` is the day the couple is on, from 1, held at the last day, and `0` before it has begun; `starts_in` is the days until `started_on` (`0` once begun); `can_edit` is whether the caller may change it — it is `active` and either shared or their own `mine` one; `created_by` is a user id or `null`; `reflection` and `partner_reflection` appear only once it is over and only when written. Each day is `{ n, text, date, open, done, skipped?, partner_done?, partner_skipped?, note, partner_note }`, `date` the couple-local `YYYY-MM-DD` it opens on and `open` whether it has |
| `GET /v1/challenges/past` | Finished and left challenges, newest first: `[{ id, title, template, status, kind, created_by, started_on, ended_at, days, my_done, partner_done }]`. `status` is `finished` or `ended`; `kind` is `together` or `mine`, `created_by` a user id or `null` (so a client can say whose a `mine` one was); `my_done` and `partner_done` count days marked done (not skipped) |
| `GET /v1/challenges/:id` | The full `Challenge` for any of the couple's challenges, going or kept. Another couple's, or an unknown id, is 404 `challenge_not_found` |
| `DELETE /v1/challenges/:id` | 204. Leaves that one, freeing a place to start another — but nothing is deleted: it becomes `status: "ended"` with `ended_at` set, keeping its days, marks and notes. 404 `challenge_not_found` for another couple's, an unknown id, one that is already over, or a `mine` one the caller did not start |
| `DELETE /v1/challenges/current` | Alias for older clients: the same, for the most recently started active challenge; 404 `challenge_not_found` if nothing is active |
| `PATCH /v1/challenges/:id/days/:n` `{ done?, skipped?, note? }` | 200 `Challenge`. Marks the day of that challenge **for the caller only** (DEC-30); `done`, `skipped` and `note` in the response are theirs, `partner_done`, `partner_skipped` and `partner_note` are the other's. `false` un-marks it, which is not the same as skipping; `note` is up to 280 characters (400 `validation_failed` on `note`), `""` clears it, and it may be sent with a mark or on its own. Sending none of the three is 400. Days open one a day on the **couple's** calendar (day *n* opens on `started_on` + *n* − 1 in their timezone, for both of them); a mark or note on a day that has not opened is 409 `day_not_open`, though earlier days can always be caught up on. The write that leaves every current member with every day marked (done or skipped) also finishes the challenge — the response then has `status: "finished"`. Once finished or ended, any write is 409 `challenge_over`; another couple's or an unknown id is 404 `challenge_not_found`, and so is a `mine` challenge the caller did not start (its creator marks, notes and ends it; the partner can only read it). A `mine` one finishes when its creator has answered every day, without the partner |
| `PATCH /v1/challenges/current/days/:n` | Alias for older clients: the same, for the most recently started active challenge; 404 `challenge_not_found` if nothing is active |
| `PATCH /v1/challenges/:id` `{ title?, started_on?, kind? }` | 200 `Challenge`. Edits an *active* challenge, including one not yet begun. `title` is 1 to 80 characters (400 `validation_failed` on `title`). `started_on` (`YYYY-MM-DD`) may change only while it has not begun (couple-local today is before `started_on`): once it has, 409 `challenge_begun` ("It’s already begun. The start can’t move now."); the new day must be today to 60 days ahead (400 on `started_on`). `kind` may be changed only by whoever started it (otherwise 400 on `kind`), and to `mine` only while the other partner has no mark or note on it — else 409 `challenge_kind_locked` ("Your partner has already joined in."); back to `together` needs room in the partner's three (409 `too_many_challenges`). A field sent with its current value is not a change. Who may edit: a shared one either partner, a `mine` one only its creator (the partner gets 404 `challenge_not_found`). Finished or ended is 409 `challenge_over` |
| `PUT /v1/challenges/:id/plan` `{ prompts: string[] }` | 200 `Challenge`. Replaces the day texts by position (day *n* is `prompts[n-1]`): 3 to 100 prompts, each 1 to 200 characters after trimming (400 `validation_failed` on `prompts`). Longer than today adds days at the end; shorter removes days from the end, and only if none of the removed days has any mark or note from anyone — else 409 `day_has_marks` ("Day *n* has been marked, so it can’t be removed.", naming the first such day). Marks and notes on kept days stay. If the new length leaves every participant having answered every day, it is finished in the same write (`status: "finished"`). Same permissions and `challenge_over` as `PATCH` |
| `PUT /v1/challenges/:id/reflection` `{ text }` | 200 `Challenge`. One reflection per person, up to 1000 characters (400 `validation_failed` on `text`); `""` removes the caller's own. Only once the challenge is finished or ended — on an active one it is 409 `challenge_not_over`; on a `mine` one only its creator may (404 `challenge_not_found` for the partner) |
| `POST /internal/tick` | Not part of the product API: one pass of the notification worker, for deployments with nowhere to run a long-lived process (`docs/DEPLOYMENT.md`). Outside `/v1`, outside the envelope, and absent entirely unless `TICK_SECRET` is set. Takes the secret as a bearer token and answers 404 to anything else, so a caller without it learns nothing. Answers `{"status","sent"}`; a pass already running answers `{"status":"already running"}` rather than starting a second. Safe to expose: every send is claimed by a row first, so a thousand calls still send each notification once |
| `GET`, `POST /v1/journal` | `{ tag, text }`. The couple's shared notebook, newest first, the same for both. `tag` is one of `Gratitude`, `Reflection`, `Memory`, `Appreciation`, `Plans`, matched exactly. The author is the session and the date is the couple's local day — neither is taken from the request |
| `PATCH /v1/journal/:id` `{ tag, text }` | 200 the updated entry, same shape as `POST`. Only the entry's author may edit it — the couple's partner gets 404, same as another couple's entry entirely (DEC-19). The date it was filed under never moves |
| `DELETE /v1/journal/:id` | 204. Only the entry's author may remove it; anyone else's attempt, including the partner's, is 404 |
| `GET`, `POST /v1/appreciations` · `DELETE /v1/appreciations/:id` | delete is the sender's undo: 204 within 30 seconds of sending; 403 `forbidden` for the partner's note; 409 `undo_window_closed` after the window. The web app offers Undo for 5 seconds and never queues it offline |
| `GET`, `POST /v1/memories` | A couple's kept moments, newest first, the same for both of them. No author, no reactions, no comments — an archive, not a feed. `location` and `note` are optional. `has_photo` is accepted on POST and ignored: the server decides whether a photo exists, and it becomes true only when a file has actually landed. `photo_url` appears on a memory that has one, carrying a version so that a replaced photo is served from a new address rather than out of a CDN's copy of the old one |
| `PUT /v1/memories/:id` `{ title, date, location, note }` | 200 the updated memory, same shape as `POST`. Either partner may edit it, since it belongs to them both — no author to check (DEC-16). The photo is untouched; use the photo endpoints for that |
| `POST /v1/memories/{id}/photo/ticket` | A signature for uploading one photo **directly to Cloudinary**, so no image byte passes through this API. Answers `{upload_url, fields}` — post the file to `upload_url` as multipart with every pair in `fields` plus `file`, changing nothing, since the signature covers exactly those values. The server chose the asset's name, so the client cannot decide where a file lands. `422 photos_unavailable` when Cloudinary is not configured |
| `PUT /v1/memories/{id}/photo` | Tell the memory the upload finished. No body — the server already knows the only name the file can have. This is the step that makes `has_photo` true, which is why a failed upload leaves a memory honest rather than showing a broken picture |
| `DELETE /v1/memories/{id}/photo` | Take the photo off a moment and delete the file at Cloudinary. The deletion happens first: if Cloudinary refuses, nothing here changes and the error says so, rather than reporting a picture gone while it is still stored. The moment itself stays. Idempotent |
| `DELETE /v1/memories/{id}` | Forget a moment entirely, its photo included and deleted with it. Idempotent — one already gone leaves the same nothing behind |
| _(no endpoint)_ `goal_crossing` | Halfway, and done. Both partners, once per crossing, keyed so that passing halfway, slipping back and passing it again says nothing the second time. Only the furthest point just passed — one contribution taking a goal from nothing to finished is one piece of news, not two. The amount is never in it (FR-NOTF-005.AC2). Gated by `goal_milestones`, which is on by default, unlike `goals` — that announces every contribution and is off for that reason |
| _(no endpoint)_ `event_over` | Once an event has finished — and hasn't already been marked `done` or `didnt_happen` — both partners (its creator only, on a `mine` event) are asked "How was it?", the body being the event's title alone, leading to the event page. An event with an end time is over then; with only a start it is taken to run two hours; with neither it is a whole day, and the question waits until the next morning rather than arriving at midnight. Asked once per event, within a day of it ending, and gated by `event_followups` — a switch of its own now, split off from `event_reminders`, since not wanting to be told beforehand says nothing about afterwards |
| _(no endpoint)_ `event_added` | When one partner creates a `together` event, the other partner — never the creator, and never on a `mine` event — is told once, named: "`<name>` added something for you both", with the event's own title as the body. Keyed on the event, so it cannot arrive twice. Gated by `partner_events` |
| _(no endpoint)_ `challenge_started` | When a partner starts a challenge (any of `template`, `custom` or `again`, together or `mine`), the other partner is told once, immediately. Keyed on the challenge, so it cannot arrive twice. Gated by `partner_challenges` |
| `POST /v1/nudge` | One partner telling the other they are thinking of them: an optional `{ "style": "cheers" \| "birthday" }` (a raised glass; the birthday wording only goes out on their birthday), nothing to reply to, and no record kept beyond the send itself. Sent immediately rather than on the next tick, because five minutes late is a different thought. Three a day; a sent one answers `{ "left": n }`, how many more today, so the limit is seen before it is met. Refused with `their_quiet_hours` or `their_day_is_full` rather than queued, so the sender is told they are asleep instead of the thought being silently dropped |
| `GET /v1/birthday` | `{ mine, partner }`, each a birthday or null: `person_id`, `first_name`, `on`, `days_until`, `turning`, `writable`, `writable_from`, `letter`, `letter_sealed`, `past`, `year`. Your partner's letter for your birthday is withheld until the day in the couple's zone |
| `PUT /v1/birthday/letter` `{ text }` | Keeps your letter for your partner's next birthday, from 14 days before. 404 `no_birthday`, 409 `too_early`, 409 `letter_open` once the day has started |
| `GET /v1/birthday/surprises` | `{ for_partner, for_me }`, the birthday week. `for_partner` (null unless your partner's next birthday is within 14 days or is today) is your plan: `birthday`, `first_name`, `turning`, `writable`, `note_dates` (mornings still free for a note), `notes`, `moments`, `reasons`, each a list of `Item` = `{ id, kind, birthday, opens_at, text, opened_at, updated_at }`. `for_me` (null if you have no birthday saved or no partner) is `birthday`, `days_until`, `opened` (`Item`s that have opened: notes, moments, reasons) and `upcoming` (`{ id, kind, opens_at }`, never text): the next sealed note only once one has opened, sealed moments only on the day, never reasons |
| `POST /v1/birthday/surprises` `{ kind, on?, at?, text }` | 201 `Item`. `kind` is `note` (`on`: a date from 7 days before the birthday to the day before, opening 07:00 couple time, one per date), `moment` (`at`: `HH:MM` on the birthday, at most 8) or `reason` (opens 00:00 on the day, at most 60). `text` is 1 to 600 characters, 280 for a reason. Nobody is notified. 404 `no_birthday`, 409 `too_early`, `date_taken`, `limit_reached`, `already_open` (a reason once the day has started), 400 `bad_date`, `bad_time`, `validation_failed` |
| `PUT /v1/birthday/surprises/{id}` `{ text, on?, at? }` | 200 `Item`. Author only and only while sealed; `on` moves a note, `at` a moment. 404 `not_found`, 409 `already_open`, `date_taken`, 400 `bad_date`, `bad_time`, `validation_failed` |
| `DELETE /v1/birthday/surprises/{id}` | 204. Author only and only while sealed. 404 `not_found`, 409 `already_open` |
| `POST /v1/birthday/surprises/{id}/open` | 200 `Item`. Recipient only; sets `opened_at` the first time. 404 `not_found` for anything sealed or not yours |
| `POST /v1/birthday/photos`, `PUT /v1/birthday/photos/{id}`, `DELETE /v1/birthday/photos/{id}` | The photographs that play in the opening, at most 24, chosen by the partner and seen by nobody else before the day. `POST` makes room for one and answers with the ticket to upload it straight to Cloudinary; `PUT` says the upload finished; `DELETE` takes it out |
| `PUT /v1/birthday/photos/{id}/caption`, `PUT /v1/birthday/photos/{id}/closing` | The giver's own touches to one photograph. `caption` takes `{text}`, one line of at most 60 characters written under the print, or empty to wipe it. `closing` takes `{closing}`: true makes it the photograph the opening ends on, in place of whichever was, and it then comes last in every list; false puts it back in the order chosen |
| `PUT /v1/birthday/wish` `{ text }` | The wish made as the candle goes out, on your own birthday and up to three hours past its midnight. `text` may be empty, and a wish made without words can be given them later the same night; once it has words they are kept as they are. Only the one who made it ever reads it, on their next birthday |
| `GET /v1/birthday/kept` | `{ mine, partner }`, birthdays gone by, newest first: `birthday`, `turning`, `letter`, `opened` (`Item`s), `photos`, `wished`. `mine` is everything you were given; `partner` holds only what you gave. `wished` says a wish was written down, on `mine` only, and never what it was |
| `GET`, `POST /v1/milestones` | The dates a couple keeps: birthdays, anniversaries, the day they met — one entity, not one per kind (BR-DATE-01). `date` is the day it happened, never the next time it comes round; which year's occurrence is being looked at is worked out by whoever asks (the list screen, the reminder worker). Either partner may add one and it belongs to them both, so there is no author. `reminder` means "remind us every year" and defaults to true; a date with it off is kept but never announced. Listed oldest first — what counts as "coming up" depends on today, so the client decides it |
| `DELETE /v1/milestones/{id}` | Remove a date, and any yearly reminder with it. Either partner may, because it belongs to them both (DEC-16). Idempotent |

### Help from AI

Suggestions for a surprise or a plan. Nothing here is saved, and every screen
works without it. Each person agrees first, and the server checks. What is
sent and to whom: [AI.md](AI.md).

| Endpoint | Notes |
| --- | --- |
| `GET /v1/assist` | `{on, words, pictures, agreed, notice, sent_to}`: which kinds of help there are, and whether the caller has agreed to the current notice |
| `PUT /v1/assist/consent` · `DELETE /v1/assist/consent` | `PUT` takes `{notice}` as `GET` gave it. Both answer as `GET` does |
| `GET`, `PUT`, `DELETE /v1/assist/shared` | `{on, mine, partner, notice, sent_to}`: who has agreed to the help that reads what both have written. `PUT` takes `{notice}`; `DELETE` stops it for both |
| `POST /v1/assist` | `{text}`, up to 300 characters, to `{kind, title, occasion, run, style, date, start_time, location}`. `kind` is `surprise` or `plan`; what wasn't clear is empty. 5 a day |
| `POST /v1/assist/words` | `{kind, tone, notes}` to `{text}`. `kind` is `letter`, `note` or `prayer`; `tone` is `warm`, `playful` or `tender`. 10 a day |
| `GET /v1/assist/designs` | `{remaining, limit, resets_at}`: how many more rounds of designs the caller can ask for today |
| `POST /v1/assist/designs` | `{occasion, notes, change?, from?}` to `{designs, remaining}`: up to 3 cards, each `{name, card, font, colors, title, picture}`. `change` is `more`, `colour`, `calm`, `bigger`, `playful` or `grown-up`, and comes with `from`, the design to change. 10 a day |
| `POST /v1/assist/pictures` | `{style, scene}` to `{mime, data}`, base64. `style` is `gouache`, `ink`, `cut-paper` or `film`. 5 a day |

Refusals: 409 `assist_consent`, `assist_notice_changed`, `assist_off` and
`assist_failed`; 429 `assist_limit`. A failed try counts.

Until both have agreed, `POST /v1/challenges/suggestions`, its tweaks and
`POST /v1/prayers/suggestions` answer 409 `ai_not_agreed` and use up nothing.
`GET /v1/questions/today` says `judge_needs_yes` instead of `can_judge`, and
asking for a reading returns the day unread.

### Studio

Something one partner designs for the other, opened in chapters. Everything
here needs a session and a couple. **Anything the caller may not see is 404
`studio_not_found`**, including a surprise its recipient hasn't discovered, a
partner's draft, and a former partner's. `STUDIO_ENABLED` off answers 403
`studio_disabled` to making, editing, scheduling and deleting; reading,
listing and cancelling still work. Responses are never cached.

The document, its blocks and its limits are defined by
`apps/api/internal/modules/studio/contract/manifest.json`, with worked examples
in `contract/fixtures/`.

#### The creator's

| Endpoint | Notes |
| --- | --- |
| `GET /v1/studio/occasions` · `GET /v1/studio/templates` | The catalogue. `occasions` also says `editing` (can anything be made) and `photos` (can it hold photographs) |
| `GET`, `POST /v1/studio/experiences` | The list is `{items, next_cursor}`. `POST` takes `occasion`, `title`, `event_date`, `timezone`, `final_local_time`, `countdown_days`, `template_id` and optionally `blank`, `slots` and `source` (an event and the date reviewed). Up to 10 drafts at once |
| `GET`, `DELETE /v1/studio/experiences/:id` | `GET` is the draft: `document`, `revision`, `state` (`draft`, `published`, `archived`, `cancelled`), `unpublished_changes`, `opened` (the chapters as released), `published_schedule`, `source`, `discovered`, `reactions` by chapter, `server_now`. `DELETE` is refused once discovered |
| `PUT …/:id/draft` | `{expected_revision, document}`. The whole document. 409 `studio_revision_conflict` when it was saved elsewhere. Saving never changes what was published |
| `POST …/:id/validate` | `{errors, warnings, normalized_schedule, discovery_at, final_at}`. Changes nothing |
| `POST …/:id/publish` | Releases every chapter at once or none. 400 `studio_not_ready` lists what is missing. 409 `studio_source_changed` until a changed event has been answered. Publishing again updates the chapters that haven't opened |
| `POST …/:id/cancel` | Stops what hasn't opened; what has stays readable |
| `POST …/:id/checkpoints` · `GET …/:id/versions` · `POST …/:id/restore` | Kept versions. The last 10 are held; published ones are never pruned |
| `POST …/:id/duplicate` | A new, unpublished copy for another date with new ids and no event link |
| `PUT`, `DELETE …/:id/event-link` | `mode` is `use_event_time` (moves the dates) or `keep_schedule`. Never writes to the calendar |
| `POST`, `GET …/:id/assets` · `PUT …/:id/assets/:asset_id/confirm` · `DELETE …/:id/assets/:asset_id` | `POST` returns a signed upload ticket, straight to the provider. `confirm` checks size and type with the provider, not the caller. Up to 30 photos each, 10 MB a photo, 100 MB a person |
| `GET /v1/studio/events/:id/entries` | The caller's own work for an event and what they have discovered of their partner's. The event itself carries no sign of either |
| `GET`, `POST /v1/studio/designs` · `GET`, `PUT`, `DELETE …/designs/:id` | Saved looks. Styling and blank slots only. `expected_revision` is in the body of `PUT` and the query of `DELETE` |

#### The recipient's

| Endpoint | Notes |
| --- | --- |
| `GET /v1/studio/received` | `{items, next_cursor}` of what has been discovered. `stage` is `countdown`, `active`, `final` (48 hours from the last chapter) or `archived`; `unopened` counts chapters that are open and unread |
| `GET /v1/studio/received/:id` | The chapters due now, each as released, and the countdown if there is one. Nothing says how many are still to come |
| `POST …/received/:id/releases/:release_id/open` | Marks it read. The creator isn't told |
| `PUT …/received/:id/releases/:release_id/reaction` | `{reaction}`, one of the manifest's or `null`. The creator sees this one |
| `GET /v1/studio/media/:id/:asset_id?w=` | The photograph itself, for its creator, or for its recipient once a chapter holding it has opened. `w` is 480, 1200 or 2000 |

Writes that create or publish accept `Idempotency-Key`; a repeat is checked
against the caller's couple again before the first answer is given back.

| Code | Status | When |
| --- | --- | --- |
| `studio_invalid_document` | 400 | The document breaks the contract; `fields` says where |
| `studio_not_ready` | 400 | Not ready to publish |
| `studio_not_confirmed` | 400 | Publish or cancel without its confirmation |
| `studio_asset_rejected` | 400 | Not an image, or not the file the ticket was for |
| `studio_disabled` | 403 | Making things is turned off |
| `studio_revision_conflict`, `studio_source_changed` | 409 | Changed elsewhere; the event moved or went |
| `studio_release_opened`, `studio_schedule_frozen`, `studio_already_seen`, `studio_cancelled`, `studio_nothing_to_cancel` | 409 | Too late for that |
| `studio_asset_not_ready`, `studio_asset_in_use`, `studio_quota_exceeded`, `studio_too_many_drafts`, `studio_too_many_designs`, `studio_no_partner`, `studio_unsupported_version` | 409 | What the name says |
| `studio_document_too_large`, `studio_asset_too_large` | 413 | Over 128 KB; over 10 MB |
| `studio_media_unavailable` | 503 | No photo provider, or it didn't answer |

### Timeline

| Endpoint | Notes |
| --- | --- |
| `GET /v1/timeline` | The couple's shared story: one read-only feed of what happened, newest first, drawn from eight other modules' own tables rather than stored anywhere itself — there is nothing to create, edit, or delete here. Query params: `before` (RFC3339 instant, optional — pages strictly earlier than it; absent means the most recent page), `filter` (`all` · `prayer` · `moments` · `plans`; unknown or absent means `all`), `limit` (`1`–`50`, default `30`, clamped rather than rejected). Answers `{ items: TimelineItem[], next }`, `next` an RFC3339 instant to pass back as the next page's `before`, or `null` once there is nothing further back |
| `GET /v1/yearbook` | Our year: which calendar years have a book to open, newest first, as `{ year, over }[]`. A year opens on 26 December of that year (the couple's own calendar) and stays open; `over` is false until it has ended. Only years with something of theirs in them are listed. Cheap to ask: no model is involved |
| `GET /v1/yearbook/:year` | One year, the same for both partners: `{ year, years, from, to, over, counts, busiest, months, first, questions, answered, notes, journal, photos }`. `counts` is the year in numbers; `months` is how many days of each month had something on them, fullest first, and `busiest` the first of those. The lines (`questions` up to 3, `notes` up to 4, `journal` up to 2, `answered` up to 4, `photos` up to 12) are the couple's own words, never written or reworded by the server. Only what both can already read is included: a question only one of them answered, letters, birthday surprises and wishes are never read. Which lines are shown is chosen once a day while the year is going and once more after it ends, then kept (stored as keys, so an edited line shows as edited and a deleted one is gone). When a model is configured it only returns keys from a list it was given, with no names, ids or dates; without one, or if it fails, plain rules choose. 404 `not_available` for a year that is not open or has nothing in it |
| `GET /v1/new-year` | The letters the two of them write each other for a new year, as the caller sees them: `{ season, mine, theirs, theirs_sealed, past }`. `season` is `{ year, opens_on, until, days_until }` from 26 December to 14 January (the couple's own calendar) and `null` otherwise. `theirs` is only ever sent once the calendar reaches `opens_on` (1 January); before that `theirs_sealed` says one is waiting. `past` is every open letter from other years, both partners', newest first |
| `PUT /v1/new-year/letter` | Body `{ text }` (up to 6000 characters). Keeps the caller's letter for the season's year, or replaces it. One per person per year. From 1 January it can be read at once. 409 `not_now` outside 26 December to 14 January. The other partner is told once that a letter is waiting (the `letter` notification), never what it says |
| `GET /v1/themes` | Our Season: a theme for each year, newest first, as `{ year, title, active, scripture, artwork, latest }[]`. Only years the couple's own calendar has reached; one written ahead stays out until its 1 January. `active` is the year they are in, and no older theme stands in when a year has none. `artwork` is `{ url, alt, width, height, card_url? }`. `latest` is `{ kind, date }` of the last thing the partner shared under the active one, or `null`. Themes are rows in the `themes` table: a new year is an insert, not a release of the app |
| `GET /v1/themes/:year` | One year: the theme with its `lines` and `entries`. `lines` are declarations and prayer points, the theme's own first (`ours: false`, fixed), then the couple's. `entries` are reflections, answered prayers and testimonies, newest first. A `private` reflection is sent to its author and nobody else. 404 `not_found` for a year without a theme or not yet begun |
| `POST /v1/themes/:year/lines`, `PUT /v1/themes/lines/:id`, `DELETE /v1/themes/lines/:id` | A couple's own declaration or prayer point: `{ kind, text }` to add (`declaration` or `prayer`, up to 300 characters), `{ text }` to change. Either partner may change or remove any of theirs. 404 `not_found` for the theme's own. An answer written for a removed prayer point stays |
| `POST /v1/themes/:year/entries`, `PUT /v1/themes/entries/:id`, `DELETE /v1/themes/entries/:id` | Something to keep: `{ kind, text, private, line_id }` to add (`reflection`, `answered` or `testimony`, up to 2000 characters), `{ text, private }` to change. Only a reflection can be `private`, and only an answered prayer can name the prayer point (`line_id`) it answers. Past years can still be written under. Author only; anyone else gets 404 `not_found`. Sends no notification |

`prayer` is every **past** published prayer week (a week still open, or not yet
shared, does not appear) plus every answered prayer, across every week the
couple has ever had. `moments` is memories, journal entries,
appreciations, and challenges that are over (finished together or left early). `plans` is finished goals and events that are done, or over without being marked `didnt_happen` (over is its end time, else its start plus two hours, else 08:00 the next morning, in the couple's timezone) — an event still ahead of the couple belongs on their
calendar, not their history.

A `TimelineItem` is `{ id, type, at, date, title, sub, path, photo_url?, actor_id? }`.
`type` is one of `prayer_week`, `prayer_answered`, `memory`, `event`, `goal`,
`journal`, `appreciation`, `challenge`. `at` is the instant the item sorts and pages by;
`date` is that instant's **couple-local** calendar day (`YYYY-MM-DD`), for
grouping by month on the client — computed here so a client never has to
reason about the couple's timezone itself (DEC-27). `path` is where tapping
the item goes. `photo_url` appears only on a `memory` that has a photo and
only when Cloudinary is configured, versioned the same way `GET /v1/memories`
already versions one. `actor_id` appears only when the item has a single
actor (who answered a prayer, wrote a journal entry, sent an appreciation,
created an event) — absent for a whole prayer week, a memory, and a finished
goal, none of which belong to one partner more than the other.

A `challenge` item is a finished or ended challenge: `title` is the challenge's title, `sub` is `Finished together` or `Ended early` (for a `mine` challenge `Finished — just <name>` or `Ended early — just <name>`, the creator's display name), `at` is when it stopped being active (`ended_at`), and `path` is `/together/challenges/<id>`. One still going is not in the timeline.

A finished goal's `at` is the last time it was touched (`updated_at`) — goals
carries no separate "completed at" column, so the moment it was marked done
stands in for when it happened. Paging is cursor-based on `at`, not an
offset, so couples who don't come back for a week don't see items shift
around when they do; ties (two items at the same instant) break the same way
on every page, by `type` then `id`.

### Notifications

| Endpoint | Notes |
| --- | --- |
| `GET`, `PATCH /v1/notifications/preferences` | `NotificationPrefs`. Every PATCH field is optional and a missing one is left alone, so the client can send one switch. `reminder_time` is `HH:MM` read in the **user's own** timezone, not the couple's (FR-NOTF-002); anything else is 400 `validation_failed` with `fields.reminder_time`. Reading does not create a row — somebody who never opens the screen gets the defaults and leaves no trace of having been asked. `prayer_answered` defaults **on** and controls FR-NOTF-008. `event_followups` gates `event_over` (split off from `event_reminders`, defaults **on**); `partner_events` gates `event_added` (defaults **on**); `partner_challenges` gates `challenge_started` (defaults **on**, and separate from `challenges`, the opt-in daily nudge). `default_event_reminder` is what the create-event screen offers as already chosen — one of `""` (no default), `"at the time"`, `"10 minutes before"`, `"30 minutes before"`, `"1 hour before"`, `"2 hours before"`, `"the morning of"`, `"1 day before"`; anything else is 400 `validation_failed` with `fields.default_event_reminder`. Defaults to `"1 hour before"`, matching what the screen always offered before this was a preference |
| `POST /v1/notifications/subscribe` | The browser's `PushSubscription.toJSON()`; 204. Keyed on `endpoint`, so re-subscribing the same browser replaces its keys rather than collecting a second row that would send everything twice. The endpoint must be `https://`. 400 `validation_failed` naming `endpoint`, `keys.p256dh` or `keys.auth` |
| `GET /v1/notifications/inbox` | `{ items: NotificationItem[], unread }`, newest first, at most 30 — the server keeps only that many per person (older rows are pruned on the next send). Each item is `{ id, kind, title, body, path, created_at, read }`. Written the moment a notification is decided to go out (claimed), whether or not a device was subscribed or the push itself failed; one still waiting on quiet hours or the daily cap is written only once it actually goes |
| `POST /v1/notifications/inbox/read` | Marks every one of the caller's rows read at once; 204. There is no per-row "mark this one read" — opening the list is what reading it means |

Preferences are per person, never per couple: partners choose their own, and one
of them turning something off says nothing about the other. Defaults are on,
except goals and challenges — following one of those is opted into rather than
something that starts buzzing on its own (FR-NOTF-006).

### Notification kinds

Every kind the worker (or a direct send, for `nudge`) can produce. "Immediate"
means the write that causes it also pokes the worker to run a pass right
away, rather than waiting for the next cron tick (`POST /internal/tick`,
every five minutes); a kind still waits out its own undo window or budget
rule regardless of when the worker next runs. "Scheduled" kinds are tied to a
moment in time (a reminder, a date) rather than to a write, so nothing pokes
them — the cron tick is the only thing that ever finds them due.

| Kind | Fires when | Recipient | Path | Preference | Timing |
| --- | --- | --- | --- | --- | --- |
| `new_week` | A new week is waiting to be set (draft, empty) | The setter, about their own week | `/prayers/set` | `new_week` | Scheduled |
| `week_published` | A week is published and has points in it | Whoever didn't publish it | `/prayers` | `new_week` (shared with `new_week` — publishing and setting are the same switch) | Immediate — poked by `prayers.Publish` |
| `prayer_reminder` | Something scheduled today is still unprayed, past the person's own reminder time | Self | `/prayers` | `prayer_reminder` | Scheduled (exempt from quiet hours/daily cap — `AskedFor`, it's a time they chose) |
| `event_reminder` | One of an event's reminders has arrived (each of up to three is its own send, keyed on the event and the moment; none once the event is `done` or `didnt_happen`) | Self (creator only on a `mine` event) | `/together/events/{id}` | `event_reminders` | Scheduled (exempt from quiet hours/daily cap, same reason) |
| `important_date` | A birthday, anniversary, or kept date is a week out or arrives today | The other partner(s) (never the birthday's own subject) | `/together/milestones` (a birthday on the day: `/together/birthday`) | `important_dates` | Scheduled |
| `birthday_today` | It is your birthday, from 08:00 couple time; says if a letter is waiting | The birthday person | `/together/birthday` | `important_dates` | Scheduled |
| `birthday_letter_reminder` | 3 days before your partner's birthday, from 08:00, if you have written no letter | The writer | `/together/birthday/letter` | `important_dates` | Scheduled |
| `birthday_surprise` | A birthday note or moment opens (within the last 6 hours, so nothing stale fires after downtime; never for reasons). Note: "A note from `<partner>`", "`<n>` days to your birthday." or "Tomorrow is your birthday.". Moment: "`<partner>`", "Something just opened for you." | The birthday person | `/` (note), `/together/birthday` (moment) | `important_dates` | Scheduled, on the first tick after it opens (exempt from quiet hours and the daily cap: `AskedFor`, the writer chose the time) |
| `studio_release` | A Studio chapter opens (within the last 6 hours; one push speaks for all that opened together). Always "Something is waiting for you in Amorae.", so a lock screen gives nothing away | The recipient | `/together/studio/received/{id}` | `important_dates` | Scheduled |
| `appreciation` | A note settles past its 30s undo window | The other partner | `/together/appreciation` | `appreciation` | Immediate — poked by `appreciation.Send` (still waits out the undo window) |
| `journal` | A journal entry is written | The other partner | `/together/journal` | `journal` | Immediate — poked by `journal.Add` |
| `goal` | Progress is logged on a goal that isn't finished | The other partner | `/together/goals` | `goals` (**off** by default — opt-in) | Immediate — poked by `goals.LogProgress` |
| `goal_crossing` | A contribution just crossed 50% or 100% of a goal's target | Both partners | `/together/goals` | `goal_milestones` | Immediate — poked by `goals.LogProgress` (same write as `goal`) |
| `challenge` | The day that has opened today on an active challenge isn't marked yet (a note alone does not count), past the morning. A challenge that has not yet begun never reminds, and a `mine` one reminds only its creator. One push per person per day across all their active challenges: with one it is that challenge's own message; with two or more the title is `N challenges today` and the body their titles joined with ` · `. Deduped per person per local date | Self | `/together/challenges` | `challenges` (**off** by default — opt-in) | Scheduled (perishable — a held one is simply dropped, not queued) |
| `prayer_answered` | A prayer is marked answered, past its 1-minute undo window | The other partner | `/prayers/answered` | `prayer_answered` | Immediate — poked by `prayers.SetAnswered` (only on marking answered, not on taking it back) |
| `both_prayed` | Both partners have prayed everything scheduled for today | Both partners | `/prayers` | `together` | Immediate — poked by `prayers.SetCompletion` (only on marking done, not on unmarking) |
| `both_marked` | Both partners have marked a day of an active challenge, or the one that just finished it (not one that was left); shared challenges only, never `mine` ones; per challenge per day, so two running challenges can each send one | Both partners | `/together/challenges` | `together` | Immediate — poked by `challenges.Mark` (only on marking, not on clearing) |
| `memory_on_this_day` | A memory's date recurs today | Both partners (one notification per day, oldest memory named) | `/together/memories` | `memories` | Scheduled |
| `event_over` | An event has just finished | Both partners on a `together` event, creator only on `mine` | `/together/events/{id}` | `event_followups` | Scheduled |
| `event_added` | A `together` event is created | The other partner (never the creator, never for a `mine` event) | `/together/events/{id}` | `partner_events` | Immediate — poked by `events.Create` |
| `challenge_started` | A challenge is created (from a template, written by the couple, or "do it again") | The other partner (never the starter). Title "`<name>` started `<title>`"; body "Day 1 opens today." or "Day 1 opens `<weekday>`." for a shared one, "Just them. Cheer them on." for a `mine` one | `/together/challenges/{id}` | `partner_challenges` (**on** by default) | Immediate — poked by `challenges.Start`; held by quiet hours and the daily cap like other partner kinds. Deduped once per challenge |
| `nudge` | A partner taps "thinking of you" | The other partner | `/` | *(none — see below)* | Immediate by nature; not part of a worker tick at all |

Two things worth flagging from this audit rather than fixing silently:

- **`nudge` has no preference toggle of its own.** It still respects the
  recipient's quiet hours and daily cap (checked directly in `Service.Nudge`,
  the same `Budget.Allows` rules the worker uses), and it has its own
  three-a-day ceiling on top — but there is no `notifications` field a
  person can switch off to stop nudges specifically, the way every other
  kind has one.
- **`goal` and `goal_crossing` both point at the goals list (`/together/goals`),
  not at the goal itself (`/together/goals/{id}`)**, unlike every event kind,
  which links straight to the event. Both routes exist; this is a narrower
  landing than it could be, not a broken one.

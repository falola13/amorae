import { whenLabel } from "@/features/anniversary/derive";
import type {
  BirthdayDay,
  Birthdays,
  BirthdaySurprises,
  KeptBirthday,
  SealedSurprise,
  SurpriseItem,
  SurprisePlan,
  SurprisesReceived,
} from "@/lib/api/types";
import { addDays, dayName, iso, parse, time12, weekdayDate } from "@/lib/dates";

/** Whose birthday today is, from where I stand. Mine first: on the rare day
 *  both fall together, the screen is mine and theirs is still a tap away. */
export function birthdayToday(b: Birthdays | undefined): "mine" | "partner" | null {
  if (b?.mine?.days_until === 0) return "mine";
  if (b?.partner?.days_until === 0) return "partner";
  return null;
}

/**
 * The writer's card on Home in the days before the partner's birthday.
 * Only ever built from the partner's day, never from mine: the person whose
 * birthday it is must see no sign of a letter until it opens. Null outside
 * the writing window and on the day itself.
 */
export function letterCard(
  partner: BirthdayDay | null | undefined,
): { title: string; row: string; sub: string } | null {
  if (!partner || partner.days_until <= 0 || !partner.writable) return null;
  const title = `${partner.first_name}’s birthday is ${whenLabel(partner.days_until)}`;
  const sub = partner.letter
    ? `Sealed until ${partner.days_until === 1 ? "tomorrow" : dayName(partner.on)}. You can still change it.`
    : "It opens on the day";
  const row = partner.letter ? "Your letter" : `Write ${partner.first_name} a letter`;
  return { title, row, sub };
}

/**
 * The partner's day as the birthday person will see it on the morning, for
 * the writer's preview: today, with the writer's own letter opened, and no
 * year yet (the server only counts it on the day).
 */
export function previewOf(partner: BirthdayDay): BirthdayDay {
  return { ...partner, days_until: 0, writable: false, letter_sealed: false, year: null };
}

/** When the letter-writing opens, said plainly: "Monday 14 June". */
export const writableFromLabel = (d: BirthdayDay) => weekdayDate(d.writable_from);

const ONES = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 31 → "Thirty-one": an age is set in words, like a line in a printed card.
 *  Past the words it knows (100 and up) it falls back to the figure. */
export function ageWords(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  const words = n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
  return words[0].toUpperCase() + words.slice(1);
}

/* Each device plays the opening once per birthday, and only for the person
   whose birthday it is. Keyed by person as well as date, so a shared tablet
   still plays it for each of them. */
const seenKey = (personId: string, on: string) => `amorae.birthday.opened.${personId}.${on}`;

export function openingSeen(personId: string, on: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(personId, on)) === "1";
  } catch {
    return false;
  }
}

export function markOpeningSeen(personId: string, on: string) {
  try {
    window.localStorage.setItem(seenKey(personId, on), "1");
  } catch {
    // Private mode: it plays again next time, which is no harm on this day.
  }
}

/* ---------- The birthday week: notes, moments, reasons ---------- */

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * An instant as the couple's own calendar and clock read it: "2031-03-09"
 * and "07:00". Every surprise is timed in the couple's timezone (the server's
 * couple-local), so the phone's own zone, which may be a trip away, is only
 * the fallback for a zone this browser doesn't know.
 */
export function localParts(instant: string, timezone: string): { date: string; clock: string } {
  const d = new Date(instant);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
    return {
      date: `${get("year")}-${get("month")}-${get("day")}`,
      clock: `${get("hour")}:${get("minute")}`,
    };
  } catch {
    return { date: iso(d), clock: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
}

/** "7:00 am": when an instant falls on the couple's clock. */
export const clockLabel = (instant: string, timezone: string) =>
  time12(localParts(instant, timezone).clock);

/** Still sealed: it opens after now. Only a sealed surprise can be changed. */
export const isSealed = (s: Pick<SurpriseItem, "opens_at">, now: Date) =>
  new Date(s.opens_at).getTime() > now.getTime();

const byOpening = <T extends { opens_at: string }>(items: T[]) =>
  [...items].sort((a, b) => new Date(a.opens_at).getTime() - new Date(b.opens_at).getTime());

/**
 * How a surprise stands, for the one who wrote it: "Sealed", "Opened 7:12 am"
 * once read (with the weekday when it was read on another day than it
 * opened), or "Opened, not read yet" in between.
 */
export function surpriseStatus(item: SurpriseItem, timezone: string, now: Date): string {
  if (isSealed(item, now)) return "Sealed";
  if (!item.opened_at) return "Opened, not read yet";
  const read = localParts(item.opened_at, timezone);
  const opened = localParts(item.opens_at, timezone);
  return read.date === opened.date
    ? `Opened ${time12(read.clock)}`
    : `Opened ${dayName(read.date)} ${time12(read.clock)}`;
}

export interface NoteRow {
  /** The morning, YYYY-MM-DD. */
  on: string;
  note: SurpriseItem | null;
  /** Whether tapping it writes or changes the note. */
  editable: boolean;
  /** Null for a morning with nothing written yet. */
  status: string | null;
}

/**
 * The seven mornings before the birthday, for the writer: each one still
 * free to write, or with a note on it. A morning that has gone by with
 * nothing on it is left out, rather than shown as a gap.
 */
export function noteRows(plan: SurprisePlan, timezone: string, now: Date): NoteRow[] {
  const day = parse(plan.birthday);
  const rows: NoteRow[] = [];
  for (let k = 7; k >= 1; k--) {
    const on = iso(addDays(day, -k));
    const note = plan.notes.find((n) => localParts(n.opens_at, timezone).date === on) ?? null;
    const free = plan.note_dates.includes(on);
    if (!note && !free) continue;
    rows.push({
      on,
      note,
      editable: plan.writable && (note ? isSealed(note, now) : free),
      status: note ? surpriseStatus(note, timezone, now) : null,
    });
  }
  return rows;
}

/** One morning of the week before: whether its note is written, or null when it can't hold one. */
export function noteOn(
  plan: SurprisePlan,
  on: string,
  timezone: string,
): { written: boolean } | null {
  if (plan.note_dates.includes(on)) return { written: false };
  return plan.notes.some((n) => localParts(n.opens_at, timezone).date === on)
    ? { written: true }
    : null;
}

/** The day's moments in the order they open. */
export const momentsInOrder = (plan: SurprisePlan) => byOpening(plan.moments);

/** The reasons counter: "12 of 30", a soft goal of one for every year. */
export function reasonCount(n: number, turning: number | null): { count: string; sub: string } {
  if (!turning) {
    return {
      count: `${n} ${n === 1 ? "reason" : "reasons"}`,
      sub: "As many as you like.",
    };
  }
  if (n < turning) return { count: `${n} of ${turning}`, sub: "One for every year, if you like." };
  if (n === turning) return { count: `${n} of ${turning}`, sub: "One for every year." };
  return { count: `${n} reasons`, sub: "More than one for every year." };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "3 notes, 2 moments, 12 reasons", leaving out what there's none of. */
export function planSummary(plan: SurprisePlan): string {
  const parts = [
    plan.notes.length ? plural(plan.notes.length, "note", "notes") : null,
    plan.moments.length ? plural(plan.moments.length, "moment", "moments") : null,
    plan.reasons.length ? plural(plan.reasons.length, "reason", "reasons") : null,
    plan.photos?.length ? plural(plan.photos.length, "photo", "photos") : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "Notes for each morning, moments on the day, reasons";
}

/**
 * The writer's card on Home in the days before the partner's birthday.
 * Built only from the plan, which only the writer is sent. Null on the day
 * itself (Home is the birthday then) and whenever nothing can be added.
 */
export function planCard(
  plan: SurprisePlan | null | undefined,
  todayIso: string,
): { title: string; sub: string } | null {
  if (!plan || !plan.writable || plan.birthday <= todayIso) return null;
  return { title: `Plan ${plan.first_name}’s birthday week`, sub: planSummary(plan) };
}

const notesOf = (r: SurprisesReceived) => byOpening(r.opened.filter((s) => s.kind === "note"));

/** The morning notes that have opened for me, oldest first. */
export const openedNotes = (r: SurprisesReceived | null | undefined) => (r ? notesOf(r) : []);

/** The reasons, in the order they were written to be read. */
export const openedReasons = (r: SurprisesReceived | null | undefined) =>
  r ? r.opened.filter((s) => s.kind === "reason") : [];

/**
 * The note for the birthday person's Home in the days before: this
 * morning's, or else the latest one still unread, so a morning missed isn't
 * lost. Null on the day itself (Home is the birthday then) and before any
 * note has opened: until then there is nothing to know.
 */
export function noteForHome(
  r: SurprisesReceived | null | undefined,
  timezone: string,
  now: Date,
): SurpriseItem | null {
  if (!r || r.days_until <= 0) return null;
  const notes = notesOf(r);
  const today = localParts(now.toISOString(), timezone).date;
  const todays = notes.filter((n) => localParts(n.opens_at, timezone).date === today);
  return todays.at(-1) ?? notes.filter((n) => !n.opened_at).at(-1) ?? null;
}

/** "Another opens tomorrow morning.", or on which morning; null when no more are coming. */
export function anotherNoteLine(
  r: SurprisesReceived | null | undefined,
  timezone: string,
  now: Date,
): string | null {
  const next = r ? byOpening(r.upcoming.filter((s) => s.kind === "note"))[0] : undefined;
  if (!next) return null;
  const on = localParts(next.opens_at, timezone).date;
  const tomorrow = iso(addDays(parse(localParts(now.toISOString(), timezone).date), 1));
  return on === tomorrow
    ? "Another opens tomorrow morning."
    : `Another opens ${dayName(on)} morning.`;
}

/** A note's first line, for a quiet reminder of it: whole if short, else cut at a word. */
export function firstLine(text: string, max = 90): string {
  const line = text.trim().split("\n")[0].trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?]+$/, "")}…`;
}

export type TimelineEntry =
  | { id: string; opens_at: string; open: true; item: SurpriseItem }
  | { id: string; opens_at: string; open: false };

/** The birthday's moments, opened and still sealed, in the order of the day. */
export function dayTimeline(r: SurprisesReceived | null | undefined): TimelineEntry[] {
  if (!r) return [];
  const opened: TimelineEntry[] = r.opened
    .filter((s) => s.kind === "moment")
    .map((item) => ({ id: item.id, opens_at: item.opens_at, open: true, item }));
  const seen = new Set(opened.map((e) => e.id));
  const sealed: TimelineEntry[] = r.upcoming
    .filter((s) => s.kind === "moment" && !seen.has(s.id))
    .map((s) => ({ id: s.id, opens_at: s.opens_at, open: false }));
  return byOpening([...opened, ...sealed]);
}

/** The next moment still to open today, for one quiet line on Home. */
export function nextMoment(
  r: SurprisesReceived | null | undefined,
  now: Date,
): SealedSurprise | null {
  if (!r || r.days_until !== 0) return null;
  return byOpening(r.upcoming.filter((s) => s.kind === "moment" && isSealed(s, now)))[0] ?? null;
}

const MAX_WAIT = 6 * 60 * 60 * 1000;
/** A beat past the seal, so the server agrees it has opened when we ask. */
const SETTLE = 1500;

/**
 * When to ask again by itself: just after the next seal known to this
 * screen breaks, whichever side it is on (the writer's statuses, the
 * birthday person's next moment). False with nothing sealed in view; focus
 * and the push that comes with an opening cover the rest.
 */
export function nextRefetchIn(data: BirthdaySurprises | undefined, nowMs: number): number | false {
  if (!data) return false;
  const p = data.for_partner;
  const times = [
    ...(p ? [...p.notes, ...p.moments, ...p.reasons] : []),
    ...(data.for_me?.upcoming ?? []),
  ]
    .map((s) => new Date(s.opens_at).getTime())
    .filter((t) => t > nowMs);
  if (times.length === 0) return false;
  return Math.min(Math.max(Math.min(...times) - nowMs + SETTLE, 1000), MAX_WAIT);
}

/** The day's moments open between these times: the hours a push may arrive. */
export const MOMENT_EARLIEST = "07:00";
export const MOMENT_LATEST = "22:55";

/** Whether a moment's "HH:MM" is one the day can hold. */
export const momentTimeOk = (t: string) =>
  /^\d{2}:\d{2}$/.test(t) && t >= MOMENT_EARLIEST && t <= MOMENT_LATEST;

/** Reasons all open at midnight on the day, so they can be added only before it. */
export const canAddReasons = (plan: SurprisePlan, todayIso: string) =>
  plan.writable && todayIso < plan.birthday;

/* ---------- The reveal ---------- */

/** "a letter, 3 surprises and 31 reasons" */
const list = (parts: string[]) =>
  parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/**
 * What is waiting, said once the gift is open: how much of it there is,
 * never what. Null when there is nothing to count.
 */
export function giftLine(
  from: string | null,
  hasLetter: boolean,
  r: SurprisesReceived | null,
): string | null {
  if (!from) return null;
  const moments = dayTimeline(r).length;
  const reasons = openedReasons(r).length;
  const parts = [
    hasLetter ? "a letter" : null,
    moments ? plural(moments, "surprise", "surprises") : null,
    reasons ? plural(reasons, "reason you are loved", "reasons you are loved") : null,
  ].filter((p): p is string => p !== null);
  return parts.length ? `From ${from}: ${list(parts)}.` : null;
}

/**
 * The writer's own plan as the birthday person will hold it once the whole
 * day has opened, for the preview. `read` is what has been tapped open in
 * this preview: it is kept on the screen only, and never sent.
 */
export function previewReceived(plan: SurprisePlan, read: ReadonlySet<string>): SurprisesReceived {
  return {
    birthday: plan.birthday,
    days_until: 0,
    opened: [...byOpening(plan.notes), ...byOpening(plan.moments), ...plan.reasons].map((s) => ({
      ...s,
      opened_at: read.has(s.id) ? s.opens_at : null,
    })),
    upcoming: [],
    photos: plan.photos,
  };
}

/** The most photographs an opening holds; the API's limit too. */
export const PHOTOS_MAX = 24;
/** The most that fits under a print on a phone, in two lines; the API's limit too. */
export const CAPTION_MAX = 60;
/** As many as the first score (36 s) has time for. Past it the longer one (84 s) plays. */
const SHORT_SCORE = 5;

/** The opening's music, long enough for its photographs. */
export const scoreFor = (photos: number) =>
  photos > SHORT_SCORE ? "/occasion/score-long.m4a" : "/occasion/score.mp3";

/** Each print's time on the table, in ms: together they fill the music between
 *  the name and the letter, but none goes by too fast to see, or lingers. */
export const printTime = (n: number) =>
  n > SHORT_SCORE
    ? Math.min(3000, Math.round(56_000 / n))
    : Math.min(4200, Math.max(3000, Math.round(16_000 / Math.max(n, 1))));

/** How much longer the last print stays than the others, in ms: the one the
 *  pile ends on is the one to be left looking at. */
export const PRINT_LINGER = 3400;
/** From this many, the pile is spread out at the end for one look at them all. */
export const SPREAD_FROM = 3;
/** How long they lie spread out, the moving apart included, in ms. */
export const PRINT_SPREAD = 4000;
/** How long the pile takes to leave once it is done with, in ms. */
export const PRINT_LEAVE = 700;

/** The whole of the photographs' part of the opening, in ms. */
export const printsTime = (n: number) =>
  n * printTime(n) + PRINT_LINGER + (n >= SPREAD_FROM ? PRINT_SPREAD : 0) + PRINT_LEAVE;

/**
 * Where each print lies when the pile is spread out: across and down from the
 * middle in px, and how much smaller. Rows and columns are chosen to keep the
 * prints as large as the screen allows, and a short last row sits centred.
 */
export function spreadPlaces(
  sizes: readonly { w: number; h: number }[],
  width: number,
  height: number,
): { x: number; y: number; s: number }[] {
  const n = sizes.length;
  const areaW = width * 0.94;
  const areaH = height * 0.76;
  let cols = 1;
  let best = 0;
  for (let c = 1; c <= Math.min(n, 8); c++) {
    // A print is taller than wide more often than not.
    const fit = Math.min(areaW / c, (areaH / Math.ceil(n / c)) * 0.8);
    if (fit > best) {
      best = fit;
      cols = c;
    }
  }
  const rows = Math.ceil(n / cols);
  const cellW = areaW / cols;
  const cellH = areaH / rows;
  return sizes.map(({ w, h }, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    return {
      x: (i - row * cols - (inRow - 1) / 2) * cellW,
      y: (row - (rows - 1) / 2) * cellH,
      s: Math.min(1, (cellW * 0.9) / Math.max(w, 1), (cellH * 0.9) / Math.max(h, 1)),
    };
  });
}

/* ---------- A birthday gone by ---------- */

/** The day as it was, for the screens that show one being lived. */
export function keptDay(k: KeptBirthday, person: { id: string; first: string }): BirthdayDay {
  return {
    person_id: person.id,
    first_name: person.first,
    on: k.birthday,
    days_until: 0,
    turning: k.turning,
    writable: false,
    writable_from: k.birthday,
    letter: k.letter,
    letter_sealed: false,
    past: [],
    year: null,
  };
}

/**
 * What that day held, all of it open. Anything the birthday person never got
 * to is still under its seal for them; the one who wrote it (`given`) already
 * knows what it says.
 */
export function keptReceived(k: KeptBirthday, given: boolean): SurprisesReceived {
  return {
    birthday: k.birthday,
    days_until: 0,
    opened: given
      ? k.opened.map((s) => ({ ...s, opened_at: s.opened_at ?? s.opens_at }))
      : k.opened,
    upcoming: [],
    photos: k.photos,
  };
}

/** Whether their birthday was in the last week, going by the next one. */
export const justHad = (day: BirthdayDay | null | undefined) =>
  Boolean(day && day.days_until >= 358);

/** From when the candle can be blown out, on the couple's clock. */
const EVENING = "18:00";

/**
 * How the day ends, once its moments have all been read: the candle from the
 * evening ("candle"), a word that something is still to come before then
 * ("later"), and nothing left to do once it is out ("wished"). Null while a
 * moment is still sealed or unread: that comes first.
 */
export function evening(
  r: SurprisesReceived | null | undefined,
  timezone: string,
  now: Date,
): "later" | "candle" | "wished" | null {
  if (!r || r.days_until !== 0) return null;
  if (r.wish) return "wished";
  if (dayTimeline(r).some((e) => !e.open || !e.item.opened_at)) return null;
  return localParts(now.toISOString(), timezone).clock < EVENING ? "later" : "candle";
}

/** How long until a seal breaks: "in 2 h 14 min", "in 9 min", "any moment now". */
export function untilLabel(opensAt: string, nowMs: number): string {
  const min = Math.ceil((new Date(opensAt).getTime() - nowMs) / 60_000);
  if (min <= 1) return "any moment now";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `in ${[h ? `${h} h` : null, m ? `${m} min` : null].filter(Boolean).join(" ")}`;
}

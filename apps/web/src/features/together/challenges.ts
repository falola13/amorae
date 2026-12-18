import type {
  Challenge,
  ChallengeCategory,
  ChallengeDay,
  ChallengeKind,
  ChallengeStatus,
  ChallengeTemplate,
} from "@/lib/api/types";
import {
  addDays,
  dayName,
  dayNum,
  daysUntil,
  iso,
  parse,
  shortMonth,
  weekdayDate,
} from "@/lib/dates";

export type Season = "" | "advent" | "lent";

/** Western Easter Sunday (Meeus/Jones/Butcher), as a local date. */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** Advent is Dec 1-24; Lent runs from Ash Wednesday to Holy Saturday. */
export function currentSeason(now: Date): Season {
  if (now.getMonth() === 11 && now.getDate() <= 24) return "advent";
  const easter = easterSunday(now.getFullYear());
  const today = iso(now);
  if (today >= iso(addDays(easter, -46)) && today < iso(easter)) return "lent";
  return "";
}

/** "Opens tomorrow", "Opens Friday", or with the date once it is a week or more away. */
export function opensLabel(dateIso: string, todayIso: string): string {
  const n = daysUntil(dateIso, parse(todayIso));
  if (n <= 1) return "Opens tomorrow";
  if (n < 7) return `Opens ${dayName(dateIso)}`;
  return `Opens ${weekdayDate(dateIso)}`;
}

/** "Mon 12 Oct". */
export const dayDateLabel = (dateIso: string): string =>
  `${dayName(dateIso).slice(0, 3)} ${dayNum(dateIso)} ${shortMonth(dateIso)}`;

/** An earlier open day you have not marked either way. Still yours to mark. */
export const isCatchUp = (d: ChallengeDay, todayN: number): boolean =>
  d.open && d.n < todayN && !d.done && !d.skipped;

/** Whether you can mark, edit, end and look back on it: a together one, or your own. A partner's
 *  "just me" challenge is theirs, and you only read it. */
export const isMarkable = (c: Pick<Challenge, "kind" | "can_edit">): boolean =>
  c.kind !== "mine" || c.can_edit;

/** Not begun yet: no day is open and "Day x of y" does not apply. */
export const isScheduled = (c: Pick<Challenge, "starts_in">): boolean => c.starts_in > 0;

/** "Starts Friday 9 October". */
export const startsLabel = (c: Pick<Challenge, "started_on">): string =>
  `Starts ${weekdayDate(c.started_on)}`;

/** "in 3 days", "tomorrow". */
export const startsIn = (n: number): string => (n === 1 ? "tomorrow" : `in ${n} days`);

/** "Starts Friday 9 October · in 3 days" for a scheduled one, otherwise "Day 2 of 7". */
export const progressLabel = (c: Challenge): string =>
  isScheduled(c)
    ? `${startsLabel(c)} · ${startsIn(c.starts_in)}`
    : `Day ${shownDay(c)} of ${c.days.length}`;

/** "Just you" on your own, "Adeola’s" on theirs, nothing on a together one. */
export function ownerLabel(
  c: Pick<Challenge, "kind" | "can_edit">,
  partner: string,
): string | null {
  if (c.kind !== "mine") return null;
  return c.can_edit ? "Just you" : `${partner}’s`;
}

/** The note on a challenge that is your partner's own. */
export const cheerOn = (partner: string): string => `${partner}’s own — cheer them on.`;

/** The number to show in "Day N of M", never past the last day. */
export const shownDay = (c: Pick<Challenge, "today_n" | "days">): number =>
  Math.max(1, Math.min(c.today_n, c.days.length));

/** Today's day when it is open and you have not marked it: what the home card offers. */
export function homeChallengeDay(c: Challenge | undefined): ChallengeDay | null {
  if (!c || c.status !== "active" || !isMarkable(c) || isScheduled(c) || c.today_n < 1) return null;
  const d = c.days.find((x) => x.n === c.today_n);
  if (!d || !d.open || d.done || d.skipped) return null;
  return d;
}

export interface HomeChallengeRow {
  c: Challenge;
  day: ChallengeDay;
}

/** How many running challenges a couple can have at once. */
export const MAX_ACTIVE = 3;
export const TOO_MANY = "Three at once is plenty — finish or end one first.";

/** How many of the running ones count against you: together ones, and your own "just me" ones.
 *  Your partner's own do not. */
export const myActiveCount = (list: readonly Challenge[] | undefined): number =>
  (list ?? []).filter((c) => c.status === "active" && isMarkable(c)).length;

/** Whether you are already at the limit. The API is the authority; this only saves a round trip. */
export const atLimit = (list: readonly Challenge[] | undefined): boolean =>
  myActiveCount(list) >= MAX_ACTIVE;

/** One row per running challenge whose today is open and unmarked, at most three. */
export function homeChallengeRows(list: readonly Challenge[] | undefined): HomeChallengeRow[] {
  const rows: HomeChallengeRow[] = [];
  for (const c of list ?? []) {
    const day = homeChallengeDay(c);
    if (day) rows.push({ c, day });
  }
  return rows.slice(0, MAX_ACTIVE);
}

/** The day a running challenge is on: today's, or the last one when it has run past. */
export const todaysDay = (c: Challenge): ChallengeDay | undefined =>
  isScheduled(c) ? undefined : (c.days.find((d) => d.n === c.today_n) ?? c.days[c.days.length - 1]);

/** The template keys that are running now, so the library can mark them. */
export const runningKeys = (list: readonly Challenge[] | undefined): Set<string> =>
  new Set(
    (list ?? []).filter((c) => c.status === "active" && isMarkable(c)).map((c) => c.template),
  );

/** The Together hub's line for challenges. */
export function challengesLine(all: readonly Challenge[]): string {
  // A proposal waiting on an answer is not running yet.
  const list = all.filter((c) => c.status === "active");
  if (list.length === 0)
    return all.some((c) => c.status === "proposed")
      ? "An idea is waiting for a yes"
      : "Something short, together";
  if (list.length === 1)
    return isScheduled(list[0])
      ? `${list[0].title}, ${startsLabel(list[0]).toLowerCase()}`
      : `${list[0].title}, day ${shownDay(list[0])} of ${list[0].days.length}`;
  return `${list.length} running`;
}

/** How many days each of you marked done. */
export const doneCount = (c: Challenge): { mine: number; partner: number } => ({
  mine: c.days.filter((d) => d.done).length,
  partner: c.days.filter((d) => d.partner_done).length,
});

/** Finished or ended: the story is closed. A proposed or declined one is not "over" in that sense. */
export const isOver = (status: ChallengeStatus): boolean =>
  status === "finished" || status === "ended";

/** Proposed by one of you and not yet answered by the other. */
export const isProposed = (c: Pick<Challenge, "status">): boolean => c.status === "proposed";

/** A proposal waiting for you: your partner made it, so the answer is yours. */
export const needsMyAnswer = (
  c: Pick<Challenge, "status" | "created_by">,
  meId?: string,
): boolean => c.status === "proposed" && Boolean(meId) && c.created_by !== meId;

/** The first proposal waiting on you, for the notice at the top of Home. */
export const proposedToMe = (
  list: readonly Challenge[] | undefined,
  meId: string | undefined,
): Challenge | undefined => (list ?? []).find((c) => needsMyAnswer(c, meId));

export const overLabel = (status: ChallengeStatus): string =>
  status === "ended" ? "Ended early" : "Finished together";

export const CATEGORY_LABEL: Record<ChallengeCategory, string> = {
  connection: "Connection",
  faith: "Faith",
  service: "Service",
  season: "For the season",
};

const ORDER: ChallengeCategory[] = ["connection", "faith", "service"];

export interface TemplateGroup {
  category: ChallengeCategory;
  label: string;
  templates: ChallengeTemplate[];
}

/** Categories in a steady order. The seasonal group comes first while its season is
 *  on, this season's own before the other; out of season it comes last. Every
 *  template stays browsable either way. */
export function groupTemplates(templates: ChallengeTemplate[], season: Season): TemplateGroup[] {
  const cats: ChallengeCategory[] = season ? ["season", ...ORDER] : [...ORDER, "season"];
  return cats
    .map((category) => {
      let list = templates.filter((t) => t.category === category);
      if (category === "season" && season) {
        list = [
          ...list.filter((t) => t.season === season),
          ...list.filter((t) => t.season !== season),
        ];
      }
      return { category, label: CATEGORY_LABEL[category], templates: list };
    })
    .filter((g) => g.templates.length > 0);
}

/** Three to suggest next: this season's own first, then ones you have not done, then the
 *  rest. Templates of another season are left out of the suggestions. */
export function pickSuggestions(
  templates: ChallengeTemplate[],
  doneKeys: readonly string[],
  now: Date,
  count = 3,
): ChallengeTemplate[] {
  const season = currentSeason(now);
  const done = new Set(doneKeys);
  const eligible = templates.filter((t) => !t.season || t.season === season);
  const inSeason = eligible.filter((t) => t.season && t.season === season);
  const plain = eligible.filter((t) => !t.season);
  return [
    ...inSeason.filter((t) => !done.has(t.key)),
    ...plain.filter((t) => !done.has(t.key)),
    ...inSeason.filter((t) => done.has(t.key)),
    ...plain.filter((t) => done.has(t.key)),
  ].slice(0, count);
}

export const MIN_CUSTOM_DAYS = 3;
// A habit runs long — thirty days off soda, ninety of walking — so a
// hundred, matching the API.
export const MAX_CUSTOM_DAYS = 100;
export const DEFAULT_CUSTOM_DAYS = 7;
export const MAX_CUSTOM_LINE = 200;
/** Quick picks for "same every day", the lengths habits tend to come in. */
export const CUSTOM_DAY_PICKS = [7, 14, 21, 30, 40, 90] as const;

/** "Same every day" repeats one line; "different each day" is one line per day. */
export type CustomMode = "same" | "each";

/** The days in a pasted list: one per line, blank lines and stray spaces ignored. */
export function linesToPrompts(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** What gets sent: the API wants a line per day, so "same" repeats it. */
export function customPrompts(
  mode: CustomMode,
  line: string,
  days: number,
  list: string,
): string[] {
  if (mode === "each") return linesToPrompts(list);
  const n = Number.isFinite(days) ? Math.round(days) : 0;
  return Array.from({ length: Math.max(0, n) }, () => line.trim());
}

/** The first thing wrong with a plan, before it is sent. */
export function planProblem(prompts: readonly string[]): string | null {
  if (prompts.length < MIN_CUSTOM_DAYS || prompts.length > MAX_CUSTOM_DAYS)
    return `Choose between ${MIN_CUSTOM_DAYS} and ${MAX_CUSTOM_DAYS} days.`;
  if (prompts.some((p) => !p.trim())) return "Each day needs a line.";
  if (prompts.some((p) => p.length > MAX_CUSTOM_LINE))
    return `Keep each day under ${MAX_CUSTOM_LINE} characters.`;
  return null;
}

/** The first thing wrong with a custom challenge, before it is sent. */
export function customProblem(title: string, prompts: readonly string[]): string | null {
  if (!title.trim()) return "Give it a name.";
  return planProblem(prompts);
}

/** The plan as it is edited: one line per day. */
export const planToText = (prompts: readonly string[]): string => prompts.join("\n");

/** The days in an edited plan. Same rule as a pasted list: a line per day, blanks ignored. */
export const planFromText = linesToPrompts;

/** "Make every day the same": rewrites the days from `fromDay` (1-based) on with one line, keeping
 *  the days before it. An empty line changes nothing. */
export function applyLine(prompts: readonly string[], line: string, fromDay = 1): string[] {
  const text = line.trim();
  if (!text) return [...prompts];
  const from = Math.max(0, fromDay - 1);
  return prompts.map((p, i) => (i >= from ? text : p));
}

/** Whether two plans differ, in length or in any day's text. */
export const planChanged = (a: readonly string[], b: readonly string[]): boolean =>
  a.length !== b.length || a.some((p, i) => p !== b[i]);

/** How far ahead a challenge may be scheduled. */
export const MAX_START_AHEAD = 60;

/** The earliest and latest day a start can be picked, as YYYY-MM-DD. */
export const startBounds = (now: Date): { min: string; max: string } => ({
  min: iso(now),
  max: iso(addDays(now, MAX_START_AHEAD)),
});

/** What is wrong with a picked start day, if anything. */
export function startProblem(dateIso: string, now: Date): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return "Pick a day to start.";
  const { min, max } = startBounds(now);
  if (dateIso < min) return "Pick today or a day after.";
  if (dateIso > max) return `Pick a day within ${MAX_START_AHEAD} days.`;
  return null;
}

/** The "started_on" to send: nothing for today, which is what the API assumes. */
export const startedOnToSend = (dateIso: string, now: Date): string | undefined =>
  dateIso && dateIso > iso(now) ? dateIso : undefined;

/** The line under "Start it?": when Day 1 opens, and for whom. */
export function startConfirm(kind: ChallengeKind, startedOn: string | undefined): string {
  if (startedOn) return `Day 1 opens ${weekdayDate(startedOn)}.`;
  return kind === "mine"
    ? "Day 1 opens today — just for you."
    : "Day 1 opens today for both of you.";
}

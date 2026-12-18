import type {
  AcceptSuggestionInput,
  ChallengeDay,
  ChallengeKind,
  ChallengeMeasure,
  ChallengeSuggestion,
  IdeaCategory,
} from "@/lib/api/types";

export const CATEGORY_NAME: Record<IdeaCategory, string> = {
  prayer: "Prayer",
  faith: "Faith",
  connection: "Connection",
  health: "Health",
  fitness: "Movement",
  food: "Food",
  money: "Money",
  home: "Home",
  learning: "Learning",
  rest: "Rest",
  fun: "Fun",
  kindness: "Kindness",
  other: "Something new",
};

/** The micro label over an idea. An unknown category from a newer API still reads. */
export const categoryName = (c: string): string =>
  (CATEGORY_NAME as Record<string, string>)[c] ?? CATEGORY_NAME.other;

const trimNum = (n: number): string => String(Math.round(n * 100) / 100);

/** "8 glasses", or just "8" when there is no unit. */
export const amount = (n: number, unit: string): string =>
  unit ? `${trimNum(n)} ${unit}` : trimNum(n);

/** "21 days · 8 glasses a day · together": the length, what is asked each day, and who. */
export function ideaMeta(
  s: Pick<ChallengeSuggestion, "days" | "measure" | "unit" | "daily_target" | "kind">,
): string {
  const parts = [`${s.days} days`];
  if (s.measure === "count" && s.daily_target != null)
    parts.push(`${amount(s.daily_target, s.unit)} a day`);
  else if (s.measure === "log") parts.push(`log ${s.unit || "a number"} each day`);
  parts.push(s.kind === "mine" ? "just you" : "together");
  return parts.join(" · ");
}

/** A short look at the plan: "Same each day: …" for one line, else the first three days. */
export function promptPreview(prompts: readonly string[]): string[] {
  if (prompts.length === 1) return [`Same each day: ${prompts[0]}`];
  return prompts.slice(0, 3).map((p, i) => `Day ${i + 1}: ${p}`);
}

/** The same look for a plan that already exists as one line per day: one line if every day says
 *  the same thing, otherwise the first three. */
export const planPreview = (days: readonly string[]): string[] =>
  days.length > 0 && days.every((d) => d === days[0])
    ? promptPreview([days[0]])
    : promptPreview(days);

/** What accepting sends: only the fields that differ from the idea as it stands. */
export function acceptOverrides(
  s: ChallengeSuggestion,
  edit: {
    title: string;
    days: number;
    unit: string;
    dailyTarget: number | null;
    kind: ChallengeKind;
    startedOn?: string;
  },
): AcceptSuggestionInput {
  const out: AcceptSuggestionInput = {};
  const title = edit.title.trim();
  if (title && title !== s.title) out.title = title;
  if (edit.days !== s.days) {
    out.days = edit.days;
    // A plan of one line a day cannot stretch to a new length; the server needs it spelled out.
    if (s.prompts.length > 1) out.prompts = resizePrompts(s.prompts, edit.days);
  }
  if (s.measure !== "check" && edit.unit.trim() !== s.unit) out.unit = edit.unit.trim();
  if (s.measure === "count" && edit.dailyTarget != null && edit.dailyTarget !== s.daily_target)
    out.daily_target = edit.dailyTarget;
  if (edit.kind !== s.kind) out.kind = edit.kind;
  if (edit.startedOn) out.started_on = edit.startedOn;
  return out;
}

/** A per-day plan at a new length: trimmed, or padded by repeating its last line. */
export function resizePrompts(prompts: readonly string[], days: number): string[] {
  if (prompts.length === 0) return [];
  return Array.from({ length: days }, (_, i) => prompts[Math.min(i, prompts.length - 1)]);
}

export const MIN_IDEA_DAYS = 3;
export const MAX_IDEA_DAYS = 100;
export const clampDays = (n: number): number =>
  Math.min(MAX_IDEA_DAYS, Math.max(MIN_IDEA_DAYS, Math.round(n) || MIN_IDEA_DAYS));

/** "2 changes left", "1 change left", "No changes left". */
export const tweaksLeftLabel = (n: number): string =>
  n <= 0 ? "No changes left" : `${n} ${n === 1 ? "change" : "changes"} left`;

/** "5 / 8 glasses": how far a count day has got, with nothing recorded counting as 0. */
export const countProgress = (
  value: number | null | undefined,
  target: number,
  unit: string,
): string => `${trimNum(value ?? 0)} / ${amount(target, unit)}`;

/** The first and the latest number you logged across the days, in day order. Null when none. */
export function logFirstLatest(
  days: readonly Pick<ChallengeDay, "n" | "value" | "partner_value">[],
  side: "mine" | "partner" = "mine",
): { first: number; latest: number } | null {
  const vals = [...days]
    .sort((a, b) => a.n - b.n)
    .map((d) => (side === "mine" ? d.value : d.partner_value))
    .filter((v): v is number => typeof v === "number");
  if (vals.length === 0) return null;
  return { first: vals[0], latest: vals[vals.length - 1] };
}

/** "Started at 82 kg, now 79 kg". */
export const firstLatestLine = (f: { first: number; latest: number }, unit: string): string =>
  `Started at ${amount(f.first, unit)}, now ${amount(f.latest, unit)}`;

/** A typed number as a value to send: whole or decimal, 0 to ten million; null when it is not one. */
export function parseValue(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 1e7 ? n : null;
}

export const isMeasured = (m: ChallengeMeasure | undefined): m is "count" | "log" =>
  m === "count" || m === "log";

/* An idea is opened on its own once per device. Which ones, and not the wording, is what is
   remembered, so a rewrite after "Ask for a change" never pops it up again. */
const SEEN_KEY = "amorae:idea-seen";
const KEEP = 20;

function readSeen(): string[] {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Whether this device has already opened the idea on its own. Storage trouble counts as seen:
 *  better a quiet card than a sheet on every visit. */
export function ideaSeen(id: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    window.localStorage.getItem(SEEN_KEY);
  } catch {
    return true;
  }
  return readSeen().includes(id);
}

export function markIdeaSeen(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const list = readSeen().filter((x) => x !== id);
    list.push(id);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(-KEEP)));
  } catch {
    /* storage unavailable: the card is still there */
  }
}

/** How many days reached the daily target, for a count challenge. */
export const daysReached = (
  days: readonly Pick<ChallengeDay, "value" | "partner_value">[],
  target: number,
  side: "mine" | "partner" = "mine",
): number =>
  days.filter((d) => {
    const v = side === "mine" ? d.value : d.partner_value;
    return typeof v === "number" && v >= target;
  }).length;

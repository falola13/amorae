import { sumOf } from "@/features/together/goals";
import type {
  AnsweredPrayer,
  Event,
  Goal,
  Memory,
  Milestone,
  NotificationPrefs,
  PrayerWeek,
} from "@/lib/api/types";
import { occursOn, upcomingMilestones } from "@/features/together/milestones";
import { isApiError } from "@/lib/api/errors";
import { eventPhase } from "@/features/together/events";
import {
  addDays,
  dayName,
  dayNum,
  daysUntil,
  iso,
  naira,
  parse,
  shortMonth,
  time12,
} from "@/lib/dates";
import { routes } from "@/lib/routes";

// True if no partner, or the API's 409 waiting_for_partner (only returned once a week was asked for).
export const isAlone = (hasPartner: boolean, weekError: unknown): boolean =>
  !hasPartner || (isApiError(weekError) && weekError.code === "waiting_for_partner");

/** Events still coming up or happening now, earliest first. */
export const upcomingEvents = (events: Event[], now: Date): Event[] =>
  events
    .filter((e) => eventPhase(e, now) !== "over")
    .sort((a, b) => (a.date + (a.start_time ?? "")).localeCompare(b.date + (b.start_time ?? "")));

/** Today's event: one on today's date, or an overnight one from yesterday that's still going. */
export const todayEvent = (upcoming: Event[], todayIso: string, now?: Date): Event | undefined =>
  upcoming.find((e) => e.date === todayIso || (now && eventPhase(e, now) === "ongoing"));

export const nextUpcomingEvent = (
  upcoming: Event[],
  todayIso: string,
  now?: Date,
): Event | undefined =>
  upcoming.find((e) => e.date !== todayIso && !(now && eventPhase(e, now) === "ongoing"));

/** The one goal still in progress, with its running total. */
export const activeGoal = (goals: Goal[]): { goal: Goal; total: number } | null => {
  const goal = goals.find((g) => !g.done);
  return goal ? { goal, total: sumOf(goal) } : null;
};

export type ComingUpItem = { key: string; title: string; sub: string; href: string } & (
  { kind: "date"; days: number } | { kind: "goal"; percent: number }
);

/** Enough to look forward to, few enough to reach the end of. */
const MOST_DATES = 5;
const MOST_GOALS = 2;
/** "Sat 2 Jan" */
const shortDay = (d: string) => `${dayName(d).slice(0, 3)} ${dayNum(d)} ${shortMonth(d)}`;
/** An important date says so from a month before. */
const DATES_AHEAD = 30;

/**
 * Plans and important dates together, nearest first, then the goals still in
 * progress. Today's are left out: Home says those on their own.
 */
export function comingUp({
  upcoming,
  milestones,
  goals,
  todayIso,
  meId,
}: {
  upcoming: Event[];
  milestones: Milestone[];
  goals: Goal[];
  todayIso: string;
  meId: string;
}): ComingUpItem[] {
  const today = parse(todayIso);
  const plans = upcoming
    .filter((e) => e.date > todayIso)
    .map((e) => ({
      kind: "date" as const,
      key: `event-${e.id}`,
      title: e.title,
      days: daysUntil(e.date, today),
      sub: [shortDay(e.date), e.start_time && time12(e.start_time)].filter(Boolean).join(", "),
      href: routes.event(e.id),
    }));
  const dates = upcomingMilestones(milestones, todayIso, DATES_AHEAD).map((m) => {
    return {
      kind: "date" as const,
      key: `date-${m.id}`,
      // One's own birthday is "your birthday", not one's name in the third person.
      title: m.source === "birthday" && m.about === meId ? "Your birthday" : m.title,
      days: m.days,
      sub: shortDay(iso(addDays(today, m.days))),
      href: routes.milestones,
    };
  });
  const working = goals
    .filter((g) => !g.done)
    .slice(0, MOST_GOALS)
    .map((g) => {
      const total = sumOf(g);
      return {
        kind: "goal" as const,
        key: `goal-${g.id}`,
        title: g.title,
        percent: Math.max(0, Math.min(100, Math.floor((total / g.target) * 100))),
        sub:
          total === 0
            ? `Target ${g.unit === "naira" ? naira(g.target) : [g.target.toLocaleString("en"), g.unit_label].filter(Boolean).join(" ")}`
            : g.unit === "naira"
              ? `${naira(total)} so far`
              : `${total.toLocaleString("en")} of ${g.target.toLocaleString("en")} ${g.unit_label ?? ""}`.trim(),
        href: routes.goal(g.id),
      };
    });
  return [...[...plans, ...dates].sort((a, b) => a.days - b.days).slice(0, MOST_DATES), ...working];
}

/** How many "This week" rows will show, for the "N things planned" caption. */
export const plannedCount = (
  upcoming: Event[],
  goal: { goal: Goal; total: number } | null,
  week: PrayerWeek | undefined,
): number => upcoming.length + (goal ? 1 : 0) + (week && week.status === "published" ? 1 : 0);

export type LastWeekSummary = { prayed: number; total: number; iSetIt: boolean };

/** The most recently finished week (history is newest-first and excludes the current week). */
export const lastWeekSummary = (
  history: PrayerWeek[] | undefined,
  meId: string,
): LastWeekSummary | null => {
  const w = history?.[0];
  return w
    ? { prayed: w.my_completed.length, total: w.points.length, iSetIt: w.setter_id === meId }
    : null;
};

/** "Off", or the reminder time as "7:00 pm". */
export const reminderLabel = (prefs: NotificationPrefs | undefined): string =>
  prefs?.prayer_reminder ? time12(prefs.reminder_time) : "Off";

/** The most recent memory from this day in an earlier year, and how many years
 *  back it is. A Feb 29 memory comes round on Feb 28 in a non-leap year (the
 *  same rule as the reminders; see occursOn). */
export function onThisDay(
  memories: Memory[],
  todayIso: string,
): { memory: Memory; yearsAgo: number } | null {
  const thisYear = Number(todayIso.slice(0, 4));
  let best: Memory | null = null;
  for (const m of memories) {
    if (Number(m.date.slice(0, 4)) >= thisYear || !occursOn(m.date, todayIso)) continue;
    if (!best || m.date > best.date) best = m;
  }
  return best ? { memory: best, yearsAgo: thisYear - Number(best.date.slice(0, 4)) } : null;
}

export const yearsAgoLabel = (n: number): string =>
  n === 1 ? "A year ago today" : `${n} years ago today`;

/** Prayers marked answered today (by either of you), latest first. The couple's
 *  own date wins when the API sent it; otherwise the local date of the instant. */
export function answeredToday(items: AnsweredPrayer[], todayIso: string): AnsweredPrayer[] {
  return items
    .filter((p) => p.answered_at && (p.answered_on ?? iso(new Date(p.answered_at))) === todayIso)
    .sort((a, b) => (b.answered_at ?? "").localeCompare(a.answered_at ?? ""));
}

import type { ThemeEntry, ThemeLine, ThemeSummary } from "@/lib/api/types";
import { daysUntil, parse } from "@/lib/dates";

export const LINE_MAX = 300;
export const ENTRY_MAX = 2000;

export const KIND_WORD: Record<ThemeEntry["kind"], string> = {
  reflection: "Reflection",
  answered: "Answered prayer",
  testimony: "Testimony",
};

/** This year's theme, the only one Home shows. None when nobody has written one yet. */
export const activeTheme = (themes: readonly ThemeSummary[] | undefined) =>
  themes?.find((t) => t.active);

const SHARED: Record<ThemeEntry["kind"], string> = {
  reflection: "shared a reflection",
  answered: "wrote down an answered prayer",
  testimony: "shared a testimony",
};

/** What the partner added today or yesterday, for the card on Home. Older than that is not news. */
export function newsLine(
  latest: ThemeSummary["latest"],
  partner: string,
  todayIso: string,
): string | null {
  if (!latest) return null;
  const days = daysUntil(latest.date, parse(todayIso));
  const when = days === 0 ? "today" : days === -1 ? "yesterday" : null;
  return when && `${partner} ${SHARED[latest.kind]} ${when}`;
}

/** A prayer point by its short name, for saying which one was answered. */
export const pointName = (l: ThemeLine) => l.title || l.text;

/** The prayer points something has been written down for. */
export const answeredPoints = (entries: readonly ThemeEntry[]): ReadonlySet<string> =>
  new Set(entries.flatMap((e) => (e.kind === "answered" && e.line_id ? [e.line_id] : [])));

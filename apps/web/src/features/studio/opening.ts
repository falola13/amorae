import { localParts } from "@/features/birthday/derive";
import { ANNOUNCED_PREFIX } from "@/lib/drafts";
import type { ReceivedSummary } from "./schemas";

// Three things can want the whole screen on the same day: the anniversary, a
// birthday, and a Studio surprise reaching its last chapter. One of them has it.

export type Turn =
  | { who: "anniversary" }
  | { who: "studio"; surprise: ReceivedSummary }
  | { who: "birthday" }
  | { who: "nobody" };

const NOBODY: Turn = { who: "nobody" };

/**
 * Whose turn it is. The anniversary always comes first. On my birthday, a
 * surprise whose last chapter opened that day stands in for the usual opening,
 * and for good: once it has been seen the other doesn't follow it. An older
 * surprise doesn't: it waits on Home.
 */
export function openingTurn(d: {
  anniversary: boolean;
  /** My birthday's date, when that is today. */
  birthday: string | null;
  /** Undefined until the server has answered; null when it couldn't. */
  received: ReceivedSummary[] | null | undefined;
  timezone: string;
  seen: (id: string) => boolean;
}): Turn {
  if (d.anniversary) return { who: "anniversary" };
  if (d.received === undefined) return NOBODY;
  const finished = (d.received ?? []).filter((r) => r.stage === "final");
  const ofTheDay = d.birthday
    ? finished.filter((r) => r.latest_at && localParts(r.latest_at, d.timezone).date === d.birthday)
    : finished;
  if (d.birthday && ofTheDay.length === 0) return { who: "birthday" };
  const surprise = ofTheDay.find((r) => r.unopened > 0 && !d.seen(r.id));
  return surprise ? { who: "studio", surprise } : NOBODY;
}

/** Only the surprise's ID, so this phone doesn't announce it twice. */
export function surpriseSeen(id: string): boolean {
  try {
    return window.localStorage.getItem(ANNOUNCED_PREFIX + id) === "1";
  } catch {
    return false;
  }
}

export function markSurpriseSeen(id: string) {
  try {
    window.localStorage.setItem(ANNOUNCED_PREFIX + id, "1");
  } catch {
    // Private mode: it is announced again next time, until it is opened.
  }
}

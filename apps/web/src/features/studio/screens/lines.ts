import { longDate, longDateYear } from "@/lib/dates";
import { occasionLabel } from "../registry";
import type { Summary } from "../schemas";

// Where a thing of mine has got to. The server calls it archived once its final
// moment has passed; a list fetched before that follows the clock to the same.

export type Progress = "making" | "scheduled" | "finished";

const passed = (at: string | undefined, now: number) => at !== undefined && Date.parse(at) <= now;

export function progressOf(s: Summary, now: number): Progress {
  if (s.state === "archived") return "finished";
  if (s.state === "published") return passed(s.final_at, now) ? "finished" : "scheduled";
  // Stopped after it was seen can't be started again; before, it's a draft.
  return s.state === "cancelled" && passed(s.discovery_at, now) ? "finished" : "making";
}

/** Changed since it was scheduled, with something still to open: the partner gets the old one. */
export const aheadOfSchedule = (
  s: Pick<Summary, "state" | "unpublished_changes" | "final_at">,
  now: number,
) => s.state === "published" && s.unpublished_changes && !passed(s.final_at, now);

const day = (instant: string) => longDate(instant.slice(0, 10));

export function summaryLine(s: Summary, now: number): string {
  const what = `${occasionLabel(s.occasion, s.occasion_label)}, ${longDateYear(s.event_date)}`;
  switch (progressOf(s, now)) {
    case "making":
      return `${what}. Not scheduled`;
    case "scheduled":
      if (aheadOfSchedule(s, now)) return `${what}. Your latest changes aren’t scheduled`;
      return s.discovery_at && !passed(s.discovery_at, now)
        ? `${what}. Hidden until ${day(s.discovery_at)}`
        : `${what}. It has begun`;
    case "finished":
      return s.state === "cancelled" ? `${what}. Stopped` : what;
  }
}

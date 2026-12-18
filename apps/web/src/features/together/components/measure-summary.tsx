import type { Challenge } from "@/lib/api/types";
import { amount, daysReached, firstLatestLine, logFirstLatest } from "../ideas";

/** One line each for the two of you on a number challenge: for a log, where it began and where
 *  it is now; for a count, on how many days the target was reached. Nothing for a tick-off one
 *  or while nothing has been recorded. Each person's numbers stay their own. */
export function MeasureSummary({
  c,
  partner,
  mine = true,
}: {
  c: Challenge;
  partner: string;
  /** False on a partner's "just me" challenge: only their line. */
  mine?: boolean;
}) {
  const unit = c.unit ?? "";
  const lines: { who: string; text: string }[] = [];
  const sides = [
    ...(mine ? [{ who: "You", side: "mine" as const }] : []),
    { who: partner, side: "partner" as const },
  ];
  for (const { who, side } of sides) {
    if (c.measure === "log") {
      const f = logFirstLatest(c.days, side);
      if (f) lines.push({ who, text: firstLatestLine(f, unit) });
    } else if (c.measure === "count" && c.daily_target != null) {
      const n = daysReached(c.days, c.daily_target, side);
      const any = c.days.some((d) => (side === "mine" ? d.value : d.partner_value) != null);
      if (any)
        lines.push({
          who,
          text: `${amount(c.daily_target, unit)} reached on ${n} of ${c.days.length} days`,
        });
    }
  }
  if (lines.length === 0) return null;
  return (
    <ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0 text-[15px] text-ink">
      {lines.map((l) => (
        <li key={l.who}>
          <span className="font-semibold text-stone">{l.who}: </span>
          {l.text}
        </li>
      ))}
    </ul>
  );
}

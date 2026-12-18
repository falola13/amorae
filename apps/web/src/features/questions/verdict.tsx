"use client";

import { cx } from "@/components/ui/cx";
import { SplitFlap } from "@/components/ui/kit";
import type { QuestionAnswer, QuestionVerdict } from "@/lib/api/types";

/**
 * How close a guess came, in words. Never a percentage: a score for how well
 * you know the person you live with is a number nobody wants to be given,
 * and "Wide" is as hard as this is allowed to be.
 */
const VERDICTS: Record<QuestionVerdict, { label: string; tone: string }> = {
  spot_on: { label: "Spot on", tone: "bg-green-tint text-green" },
  close: { label: "Close", tone: "bg-plum-tint text-plum" },
  wide: { label: "Wide", tone: "bg-paper text-stone" },
};

/** The verdict and its one line, or nothing at all while it is unread. */
export function VerdictTag({ answer, className }: { answer: QuestionAnswer; className?: string }) {
  if (!answer.verdict) return null;
  const v = VERDICTS[answer.verdict];
  return (
    <span className={cx("flex flex-wrap items-center gap-x-2.5 gap-y-1", className)}>
      <SplitFlap
        text={v.label.toUpperCase()}
        tileClassName="h-9 w-7 bg-ink text-surface text-[18px]"
      />
      {answer.note ? <span className="text-support text-stone">{answer.note}</span> : null}
    </span>
  );
}

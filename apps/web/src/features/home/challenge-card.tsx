"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/kit";
import { ChallengeNoteSheet } from "@/features/together/components/challenge-note-sheet";
import { homeChallengeRows } from "@/features/together/challenges";
import { useActiveChallenges, useChallengeDay } from "@/features/together/hooks";
import { DayValueInput } from "@/features/together/components/day-value";
import { amount, countProgress, isMeasured } from "@/features/together/ideas";
import { routes } from "@/lib/routes";

/** Today's open, unmarked prompt for each running challenge (at most three), one row each.
 *  A row goes once you have marked it; the card goes when none are left. The note sheet
 *  outlives the card. */
export function HomeChallengeCard({
  partner,
  embedded = false,
}: {
  partner: string;
  embedded?: boolean;
}) {
  const active = useActiveChallenges();
  const set = useChallengeDay();
  const [noting, setNoting] = useState<{ id: string; n: number } | null>(null);
  const rows = homeChallengeRows(active.data);

  const save = (id: string, n: number, note: string) => {
    const close = () => setNoting(null);
    // One request for the mark and the note, so the last day is not closed off before its note.
    set.mutate(
      { id, n, patch: { done: true, ...(note ? { note } : {}) } },
      { onSuccess: close, onQueued: close },
    );
  };

  return (
    <>
      {rows.length > 0 ? (
        // A section of the page with ruled items, not a second card: Home keeps
        // at most one raised leaf.
        <section
          id="today-challenges"
          aria-label="Today’s challenges"
          className={
            embedded
              ? "mt-3 flex scroll-mt-24 flex-col rounded-[14px]"
              : "mt-8 flex scroll-mt-24 flex-col gap-1 rounded-[14px]"
          }
        >
          {embedded ? null : (
            <h2 className="m-0 font-text text-section italic text-ink">Today’s challenges</h2>
          )}
          <ul className="m-0 flex list-none flex-col p-0">
            {rows.map(({ c, day }) => (
              <li
                key={c.id}
                className="flex flex-col gap-2.5 border-b border-line py-3 last:border-b-0"
              >
                <Link
                  href={routes.challenge(c.id)}
                  className="press font-text text-bodylg text-ink no-underline"
                >
                  {c.title} · Day {day.n}: {day.text}
                </Link>
                {isMeasured(c.measure) ? (
                  <div className="flex flex-col gap-1.5">
                    {typeof day.value === "number" ? (
                      <span className="text-support font-semibold text-stone">
                        {c.measure === "count" && c.daily_target != null
                          ? countProgress(day.value, c.daily_target, c.unit ?? "")
                          : amount(day.value, c.unit ?? "")}
                      </span>
                    ) : c.measure === "count" && c.daily_target != null ? (
                      <span className="text-support font-semibold text-stone">
                        {countProgress(0, c.daily_target, c.unit ?? "")}
                      </span>
                    ) : null}
                    <DayValueInput
                      key={`${c.id}-${day.n}-${day.value ?? "none"}`}
                      saved={day.value}
                      unit={c.unit ?? ""}
                      label={`${c.unit || "Number"} for ${c.title}`}
                      busy={set.isPending}
                      onSave={(value) => set.mutate({ id: c.id, n: day.n, patch: { value } })}
                    />
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    icon="check"
                    onClick={() => setNoting({ id: c.id, n: day.n })}
                  >
                    Done
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ChallengeNoteSheet
        open={noting !== null}
        onClose={() => setNoting(null)}
        partner={partner}
        marking
        busy={set.isPending}
        onSave={(note) => noting !== null && save(noting.id, noting.n, note)}
      />
    </>
  );
}

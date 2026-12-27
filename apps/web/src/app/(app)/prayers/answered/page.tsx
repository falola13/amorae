"use client";

import { Main } from "@/components/layout/screen";
import {
  EmptyState,
  LinkButton,
  Micro,
  Ornament,
  Odometer,
  Para,
  Skeleton,
  Title,
  TopBar,
} from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useAnswered } from "@/features/prayers/hooks";
import type { AnsweredPrayer } from "@/lib/api/types";
import { longDate, monthName } from "@/lib/dates";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

// Deliberately no count or filter of unanswered prayers.
function Answered({ a }: { a: AnsweredPrayer }) {
  return (
    <article className="pebble flex flex-col gap-1 p-[22px]">
      <div className="text-bodylg font-semibold tracking-[-0.01em]">{a.title}</div>
      {a.answer_note ? (
        <p className="m-0 mt-0.5 text-[15px] leading-[1.55] text-stone" data-selectable>
          {a.answer_note}
        </p>
      ) : null}
      {/* Both dates shown: the gap between them is the point. */}
      <div className="mt-0.5 text-support text-stone">
        Prayed {longDate(a.week_start)} {a.week_start.slice(0, 4)}
        {a.answered_on ? ` · answered ${longDate(a.answered_on)}` : ""}
      </div>
    </article>
  );
}

export default function AnsweredPage() {
  const answered = useAnswered();
  // Opened from Home and Together too.
  const { bar } = useGoBack(routes.prayers);
  return (
    <>
      <TopBar {...bar} />
      <Main>
        <div className="pt-2">
          <Title size="display">Answered</Title>
        </div>
        <QueryState queries={[answered]} loading={<Skeleton lines={4} />}>
          {(items) => {
            if (items.length === 0) {
              return (
                <EmptyState
                  ghost="dots"
                  title="Nothing marked yet."
                  text="When something you prayed for happens, mark it from the prayer itself, however long afterwards. It will be kept here."
                  cta={<LinkButton href={routes.prayers}>Go to this week’s prayers</LinkButton>}
                />
              );
            }
            const groups: { month: string; items: AnsweredPrayer[] }[] = [];
            for (const a of items) {
              const on = a.answered_on ?? a.answered_at!.slice(0, 10);
              const m = `${monthName(on)} ${on.slice(0, 4)}`;
              const g = groups[groups.length - 1];
              if (g && g.month === m) g.items.push(a);
              else groups.push({ month: m, items: [a] });
            }
            return (
              <>
                <Para className="mt-1.5">
                  What the two of you have prayed for, and seen happen.
                </Para>
                <div className="mt-2 flex flex-col pb-4">
                  {groups.map((g) => (
                    <div key={g.month}>
                      <div className="pb-3 pt-8">
                        <Micro>{g.month}</Micro>
                      </div>
                      <div className="flex flex-col gap-3">
                        {g.items.map((a) => (
                          <Answered key={a.id} a={a} />
                        ))}
                      </div>
                    </div>
                  ))}
                  <Ornament />
                  <p className="m-0 text-center text-support text-stone">
                    {items.length === 1 ? (
                      "One prayer answered so far."
                    ) : (
                      <>
                        <Odometer value={items.length} /> prayers answered so far.
                      </>
                    )}
                  </p>
                </div>
              </>
            );
          }}
        </QueryState>
      </Main>
    </>
  );
}

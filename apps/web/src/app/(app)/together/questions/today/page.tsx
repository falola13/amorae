"use client";

import { Main } from "@/components/layout/screen";
import { EmptyState, LinkButton, Skeleton, TopBar } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { TodayReveal } from "@/features/home/question-card";
import { useTodayQuestion } from "@/features/questions/hooks";
import { routes } from "@/lib/routes";

/** Today's two answers, opened, on a screen of their own. */
export default function TodayQuestion() {
  const today = useTodayQuestion();
  const partner = (useCouple().data?.partner?.display_name ?? "your partner").split(" ")[0];

  return (
    <>
      <TopBar back="Home" backHref={routes.home} />
      <Main>
        <QueryState queries={[today]} loading={<Skeleton />}>
          {(data) =>
            data.mine && data.theirs ? (
              <div className="pb-10">
                <TodayReveal today={data} first={partner} />
              </div>
            ) : (
              <EmptyState
                ghost="lines"
                title="Not open yet."
                text={
                  data.mine
                    ? `Your answer is sealed until ${partner} writes theirs.`
                    : "Write your answer on Home first. Both open together."
                }
                cta={
                  <LinkButton variant="secondary" href={routes.home}>
                    Back to Home
                  </LinkButton>
                }
              />
            )
          }
        </QueryState>
      </Main>
    </>
  );
}

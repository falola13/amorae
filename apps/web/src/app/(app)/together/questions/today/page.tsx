"use client";

import { Main } from "@/components/layout/screen";
import { EmptyState, LinkButton, Skeleton, TopBar } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { TodayReveal } from "@/features/home/question-card";
import { useTodayQuestion } from "@/features/questions/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

/** Today's two answers, opened, on a screen of their own. */
export default function TodayQuestion() {
  const today = useTodayQuestion();
  const partner = (useCouple().data?.partner?.display_name ?? "your partner").split(" ")[0];

  const { bar } = useGoBack(routes.home);

  return (
    <>
      <TopBar {...bar} />
      <Main>
        <QueryState queries={[today]} loading={<Skeleton />}>
          {(data) =>
            data.mine && data.theirs ? (
              <div className="pb-10">
                <TodayReveal today={data} first={partner} />
              </div>
            ) : (
              <EmptyState
                as="h1"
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

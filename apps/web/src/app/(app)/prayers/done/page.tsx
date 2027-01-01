"use client";

import { useCouple } from "@/features/couple/hooks";
import { todaysPoints } from "@/features/prayers/derive";
import { useWeek } from "@/features/prayers/hooks";
import { Main } from "@/components/layout/screen";
import { EmptyState, LinkButton, Para, Segments, Title } from "@/components/ui/kit";
import { routes } from "@/lib/routes";

function NotYet() {
  return (
    <>
      <div className="h-11 shrink-0" />
      <Main>
        <EmptyState
          as="h1"
          ghost="lines"
          title="Not prayed yet today"
          text="Today’s prayers are waiting whenever you’re ready."
          cta={<LinkButton href={routes.prayers}>Go to prayers</LinkButton>}
        />
      </Main>
    </>
  );
}

export default function Completion() {
  const week = useWeek();
  const couple = useCouple();
  const n = week.data ? todaysPoints(week.data).length : 5;
  const partner = couple.data?.partner?.display_name ?? "Your partner";
  // Opened from a bookmark or an old tab: nothing has been prayed to celebrate.
  if (week.data && week.data.my_completed.length === 0) return <NotYet />;
  return (
    <>
      <div className="h-11 shrink-0" />
      <Main className="justify-center gap-5 px-8 pb-6">
        <svg
          width="56"
          height="56"
          viewBox="0 0 56 56"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          className="text-green"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="28" cy="28" r="26" opacity="0.35" />
          <path
            d="M18 28.5l7 7 13.5-14"
            strokeWidth="2"
            className="draw-check"
            style={{ animation: "draw 0.5s 0.15s ease-out forwards" }}
          />
        </svg>
        <Title size="lg">You&rsquo;ve prayed through today.</Title>
        <Para size="lg">
          {n === 1 ? "Today’s prayer" : `Today’s ${n} prayers`}, in your own time. {partner} will
          see that you&rsquo;ve prayed today.
        </Para>
        <Segments total={n} done={n} color="bg-green" height={4} className="mt-1 w-32" />
      </Main>
      <div className="flex shrink-0 flex-col gap-2 px-6 pt-4 pb-3">
        <LinkButton href={routes.home} replace>
          Done
        </LinkButton>
        <LinkButton
          href={week.data ? routes.historyWeek(week.data.id) : routes.history}
          variant="text"
          icon="pencil"
        >
          Add a reflection
        </LinkButton>
      </div>
    </>
  );
}

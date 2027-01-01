"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { Main } from "@/components/layout/screen";
import { EmptyState, LinkButton, LoadProblem, Skeleton, TopBar } from "@/components/ui/kit";
import { useOccasionTheme } from "@/features/anniversary/occasion";
import { useKeptBirthdays } from "@/features/birthday/hooks";
import { KeptBirthdayView } from "@/features/birthday/kept";
import { useCouple } from "@/features/couple/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

export default function KeptBirthdayPage() {
  return (
    <Suspense fallback={null}>
      <Kept />
    </Suspense>
  );
}

/** A birthday gone by, opened again: ?on= is which, and ?given=1 my partner's, as I gave it. */
function Kept() {
  const params = useSearchParams();
  const on = params.get("on");
  const given = params.get("given") === "1";
  const all = useKeptBirthdays();
  const couple = useCouple();
  const kept = all.data?.[given ? "partner" : "mine"].find((k) => k.birthday === on);
  useOccasionTheme(true, "birthday");
  const { bar } = useGoBack(routes.birthday());

  return (
    <>
      <TopBar {...bar} />
      <Main className="pb-16">
        {all.isPending || !couple.data ? (
          <Skeleton lines={5} />
        ) : all.isError ? (
          <LoadProblem
            icon="alert"
            tone="error"
            title="That birthday didn’t load"
            text="Nothing is lost."
            onRetry={() => void all.refetch()}
          />
        ) : kept ? (
          <KeptBirthdayView kept={kept} given={given} couple={couple.data} />
        ) : (
          <EmptyState
            as="h1"
            ghost="lines"
            title="Nothing kept from that day."
            text="Birthdays are kept here once they have been."
            cta={
              <LinkButton variant="secondary" href={routes.birthday()}>
                Back to birthdays
              </LinkButton>
            }
          />
        )}
      </Main>
    </>
  );
}

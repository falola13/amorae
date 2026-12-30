"use client";

import { Main } from "@/components/layout/screen";
import { LoadProblem, Skeleton, TopBar } from "@/components/ui/kit";
import { useCouple } from "@/features/couple/hooks";
import { useNewYear } from "@/features/newyear/hooks";
import { NewYearLetters } from "@/features/newyear/letters";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

/** A letter each for the new year: written in December's last days, opened on 1 January. */
export default function NewYearPage() {
  const newYear = useNewYear();
  const couple = useCouple();
  const { bar } = useGoBack(routes.history);
  const n = newYear.data;

  return (
    <>
      <TopBar {...bar} />
      <Main className="pb-12">
        {n && couple.data ? (
          <NewYearLetters n={n} couple={couple.data} />
        ) : newYear.isError ? (
          <LoadProblem
            icon="alert"
            tone="error"
            title="Your letters didn’t load"
            text="Nothing is lost."
            onRetry={() => void newYear.refetch()}
          />
        ) : (
          <div className="pt-6">
            <Skeleton lines={4} />
          </div>
        )}
      </Main>
    </>
  );
}

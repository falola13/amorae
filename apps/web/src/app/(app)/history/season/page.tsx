"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { Main } from "@/components/layout/screen";
import { LinkButton, LoadProblem, Para, Skeleton, Title, TopBar } from "@/components/ui/kit";
import { localParts } from "@/features/birthday/derive";
import { useCouple } from "@/features/couple/hooks";
import { useTheme } from "@/features/themes/hooks";
import { ThemePage } from "@/features/themes/theme-page";
import { isAbsence } from "@/lib/api/envelope";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { today } from "@/lib/today";

export default function SeasonPage() {
  return (
    <Suspense fallback={null}>
      <Season />
    </Suspense>
  );
}

/** Our Season: one year's theme. ?y= is which year. */
function Season() {
  const asked = useSearchParams().get("y");
  const y = asked === null ? today().getFullYear() : Number(asked);
  const year = Number.isInteger(y) && y >= 2000 && y <= 9999 ? y : null;
  const theme = useTheme(year);
  const couple = useCouple();
  const { bar } = useGoBack(routes.home);

  return (
    <>
      <TopBar {...bar} />
      <Main className="pb-12">
        {theme.data && couple.data ? (
          <ThemePage
            theme={theme.data}
            couple={couple.data}
            todayIso={localParts(today().toISOString(), couple.data.timezone).date}
          />
        ) : year === null || (theme.isError && isAbsence(theme.error)) ? (
          <div className="flex flex-col gap-3 pt-6">
            <Title>No theme for that year</Title>
            <Para>A year&rsquo;s theme opens on its 1 January.</Para>
            <LinkButton href={routes.themes} className="mt-3">
              See every season
            </LinkButton>
          </div>
        ) : theme.isError || couple.isError ? (
          <LoadProblem
            icon="alert"
            tone="error"
            title="Our Season didn’t load"
            text="Nothing is lost."
            onRetry={() => {
              void theme.refetch();
              void couple.refetch();
            }}
          />
        ) : (
          <div className="pt-2">
            <div
              aria-hidden="true"
              className="aspect-square w-full animate-breathe rounded-card bg-faint"
            />
            <div className="pt-6">
              <Skeleton lines={4} />
            </div>
          </div>
        )}
      </Main>
    </>
  );
}

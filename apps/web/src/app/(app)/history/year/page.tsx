"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { OnTop } from "@/features/anniversary/celebrate";
import { useCouple } from "@/features/couple/hooks";
import { useYearBook } from "@/features/year/hooks";
import { YearStory, YearWaiting } from "@/features/year/story";
import { isAbsence } from "@/lib/api/envelope";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

export default function YearPage() {
  return (
    <Suspense fallback={null}>
      <Year />
    </Suspense>
  );
}

/** Our year, played: ?y= is which year. Nothing else is on this page. */
function Year() {
  const y = Number(useSearchParams().get("y"));
  const year = Number.isInteger(y) && y >= 2000 && y <= 9999 ? y : null;
  const book = useYearBook(year);
  const couple = useCouple();
  const { goBack } = useGoBack(routes.history);

  return (
    <OnTop>
      {year === null || (book.isError && isAbsence(book.error)) ? (
        <YearWaiting
          title="That year isn’t ready"
          text="A year opens in its last week, once there is something of yours in it."
          onClose={goBack}
        />
      ) : book.isError ? (
        <YearWaiting
          title="Your year didn’t open"
          text="Nothing is lost. It is all still where you wrote it."
          onClose={goBack}
          onRetry={() => void book.refetch()}
        />
      ) : book.data && couple.data ? (
        <YearStory book={book.data} couple={couple.data} onClose={goBack} />
      ) : (
        <YearWaiting
          busy
          title="Gathering your year"
          text="Only what the two of you wrote."
          onClose={goBack}
        />
      )}
    </OnTop>
  );
}

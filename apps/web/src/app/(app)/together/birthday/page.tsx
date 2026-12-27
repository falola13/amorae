"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Main } from "@/components/layout/screen";
import { LoadProblem, Skeleton, TopBar } from "@/components/ui/kit";
import { useOccasionTheme } from "@/features/anniversary/occasion";
import { BirthdayArt } from "@/features/birthday/art";
import { MineDay, NotToday, PartnerDay, WeekPreview } from "@/features/birthday/day";
import { birthdayToday, previewOf } from "@/features/birthday/derive";
import { useBirthday } from "@/features/birthday/hooks";
import { useCouple } from "@/features/couple/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

export default function BirthdayPage() {
  return (
    <Suspense fallback={null}>
      <Birthday />
    </Suspense>
  );
}

/**
 * A birthday's own page. On my birthday it is my day; on my partner's, the
 * cheer, the letter I wrote and a blessing for them; any other day, a calm
 * count to the next one and, in the fortnight before theirs, the letter.
 *
 * ?preview=1 is for the writer: exactly what the birthday person will see
 * that morning, built from my side of the data (my own letter shown open),
 * with nothing sent and nothing remembered as seen. ?preview=week is the
 * same for the days before.
 */
function Birthday() {
  const asked = useSearchParams().get("preview");
  const preview = asked === "1" || asked === "week";
  const [peeks, setPeeks] = useState(0);
  const birthdays = useBirthday();
  const couple = useCouple();
  const b = birthdays.data;
  const whose = birthdayToday(b);
  // Only a preview of a day still to come; on the day itself it is the day.
  const previewing = preview && !whose && b?.partner ? b.partner : null;
  const week = previewing !== null && asked === "week";
  // The day brings its own photograph, by candlelight (TodayHero).
  const night = (previewing !== null && !week) || whose === "mine";
  useOccasionTheme(whose !== null || previewing !== null, "birthday");
  const router = useRouter();
  const { bar } = useGoBack(routes.together);

  return (
    <>
      {night ? null : <BirthdayArt peeks={peeks} />}
      {/* A preview shares this path, and is only reached from the page itself. */}
      <TopBar {...(preview ? { back: "Birthdays", onBack: () => router.back() } : bar)} />
      <Main className="pb-16">
        {birthdays.isPending || !couple.data ? (
          <div className="pt-[min(46vw,236px)] md:pt-12">
            <Skeleton lines={4} />
          </div>
        ) : birthdays.isError || !b ? (
          <div className="pt-[min(46vw,236px)] md:pt-12">
            <LoadProblem
              icon="alert"
              tone="error"
              title="The birthday didn’t load"
              text="Nothing is lost."
              onRetry={() => void birthdays.refetch()}
            />
          </div>
        ) : previewing && week ? (
          <WeekPreview
            day={previewing}
            couple={couple.data}
            onPeek={() => setPeeks((n) => n + 1)}
          />
        ) : previewing ? (
          <MineDay day={previewOf(previewing)} couple={couple.data} preview />
        ) : whose === "mine" && b.mine ? (
          <MineDay day={b.mine} couple={couple.data} />
        ) : whose === "partner" && b.partner ? (
          <PartnerDay day={b.partner} couple={couple.data} />
        ) : (
          <NotToday mine={b.mine} partner={b.partner} couple={couple.data} />
        )}
      </Main>
    </>
  );
}

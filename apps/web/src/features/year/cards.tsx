"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Odometer } from "@/components/ui/kit";
import { routes } from "@/lib/routes";
import { useYears } from "./hooks";
import { cardYear, yearSeen } from "./pages";

const never = () => () => {};

/** Whether this phone has read the year through. False on the server and until it can be looked up. */
function useSeen(coupleId: string, year: number) {
  return useSyncExternalStore(
    never,
    () => yearSeen(coupleId, year),
    () => false,
  );
}

/** One year as a card to open: the year itself, set large on the dark of its stage. */
function YearCard({
  year,
  kicker,
  line,
  action,
}: {
  year: number;
  kicker: string;
  line: string;
  action: string;
}) {
  return (
    <Link
      href={routes.year(year)}
      className="press relative flex min-h-[148px] items-center justify-between gap-4 overflow-hidden rounded-[22px] bg-[#1f1c18] px-5 py-5 text-[#fbf7f0] no-underline shadow-[0_22px_44px_-26px_rgba(40,25,15,0.7)]"
    >
      <span className="flex min-w-0 flex-col">
        <span className="lining text-[12px] font-semibold uppercase tracking-[0.18em] text-[#e6dccf]">
          {kicker}
        </span>
        <span className="mt-2 font-text text-[20px] leading-[1.22] tracking-[-0.01em]">{line}</span>
        <span className="mt-2 text-[15px] font-semibold text-[#e9cdd9]">{action}</span>
      </span>
      <span className="shrink-0 font-text text-[54px] leading-none tracking-[-0.04em]">
        <Odometer value={year} />
      </span>
    </Link>
  );
}

function HomeCard({ year, coupleId }: { year: number; coupleId: string }) {
  const seen = useSeen(coupleId, year);
  return (
    <div className="mt-6">
      <YearCard
        year={year}
        kicker="Our year"
        line={seen ? "Yours to read whenever you like." : "Your year, in your own words."}
        action={seen ? "Open it again" : "It’s ready to open"}
      />
    </div>
  );
}

/**
 * Home, in a year's last week and the two after it: the way in. The rest of
 * the time it asks nothing of the server and shows nothing.
 */
export function YearHomeCard({ todayIso, coupleId }: { todayIso: string; coupleId: string }) {
  const year = cardYear(todayIso);
  const open = useYears(year !== null).data?.find((s) => s.year === year);
  if (year === null || !open) return null;
  return <HomeCard year={year} coupleId={coupleId} />;
}

/** Our story: every year with a book, newest first, to open whenever they like. */
export function YearShelf() {
  const years = useYears().data;
  if (!years || years.length === 0) return null;
  const [latest, ...older] = years;
  return (
    <div className="mt-4 flex flex-col gap-3">
      <YearCard
        year={latest.year}
        kicker="Our year"
        line={latest.over ? "The year, in your own words." : "This year, in your own words."}
        action="Open it"
      />
      {older.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0">
          <span className="text-support text-stone">Earlier years</span>
          {older.map((y) => (
            <Link
              key={y.year}
              href={routes.year(y.year)}
              className="press flex min-h-11 items-center px-2.5 text-support font-semibold text-plum no-underline"
            >
              {y.year}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

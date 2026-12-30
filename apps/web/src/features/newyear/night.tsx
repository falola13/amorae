"use client";

import { useEffect, useState } from "react";

import { Odometer } from "@/components/ui/kit";
import { localParts } from "@/features/birthday/derive";
import { minutesToMidnight, newYearNight, waitWords } from "./derive";

/** The time now, looked at again every so often and on coming back to the app. */
function useInstant(everyMs: number) {
  const [at, setAt] = useState(() => new Date().toISOString());
  useEffect(() => {
    const look = () => setAt(new Date().toISOString());
    const t = setInterval(look, everyMs);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", look);
    };
  }, [everyMs]);
  return at;
}

/**
 * Home on New Year's Eve and New Year's Day, in place of the season's card:
 * the candle on the dark table, the year in large type, and through the last
 * night the time left of it. It keeps its own clock, in the couple's
 * timezone, so it turns over at their midnight, the moment the letters open.
 */
export function NewYearNight({ timezone }: { timezone: string }) {
  const { date, clock } = localParts(useInstant(20_000), timezone);
  const night = newYearNight(date);
  if (!night) return null;
  const eve = night.kind === "eve";
  const wait = eve ? waitWords(minutesToMidnight(clock)) : null;
  return (
    <section
      aria-label={
        eve ? `New Year’s Eve. ${night.year} in ${wait}.` : `Happy New Year. ${night.year}.`
      }
      className="relative mt-5 flex min-h-[224px] animate-rise flex-col justify-end overflow-hidden rounded-card bg-[#1f1c18] px-[22px] pb-6 pt-6 text-[#fbf7f0] shadow-pebble"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed local photograph, already sized */}
      <img
        src="/occasion/candle-first.webp"
        alt=""
        className="absolute inset-y-0 right-0 h-full w-[58%] object-cover object-[40%_38%] [mask-image:linear-gradient(to_right,transparent,#000_42%)]"
      />
      {/* Kept to the left of the candle, so no line runs across it. */}
      <div aria-hidden="true" className="relative flex max-w-[58%] flex-col">
        <span className="lining text-[12px] font-semibold uppercase tracking-[0.18em] text-[#e6dccf]">
          {eve ? "New Year’s Eve" : "New Year’s Day"}
        </span>
        <span className="lining mt-2 font-text text-[76px] font-[340] leading-[0.95] tracking-[-0.03em] md:text-[92px]">
          <Odometer value={night.year} />
        </span>
        <span className="mt-2 font-text text-[20px] italic leading-[1.3]">
          {eve ? `in ${wait}` : "Happy New Year"}
        </span>
        <span className="mt-1 text-[15px] font-semibold text-[#e9cdd9]">
          {eve ? "The last night of the year, together" : "Here’s to the year ahead"}
        </span>
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";

import { AnimatedMark } from "@/components/icons";
import { cx } from "@/components/ui/cx";
import { useSeason } from "@/features/season/hooks";

/** After this long, say so, rather than breathing at someone indefinitely. */
const SLOW_MS = 8000;

/** Opening screen while the couple loads. The waiting indicator fades in at
 *  1.2s, so it only shows on slow loads; prefers-reduced-motion just shows
 *  the finished composition (tokens in globals.css). */
export function SplashView({ label = "Opening your space" }: { label?: string }) {
  const [slow, setSlow] = useState(false);
  // Advent to Epiphany: the mark is drawn in gold, with a star over it.
  const season = useSeason();
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col bg-bg md:max-w-[640px]">
      <div className="flex grow flex-col items-center justify-center gap-3.5 pb-10">
        <span className="relative">
          <AnimatedMark
            size={56}
            className={cx(season ? "text-gold" : "text-plum", "md:h-16 md:w-16")}
          />
          {season ? (
            <svg
              width="18"
              height="18"
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="absolute -right-3 -top-2 animate-twinkle text-gold"
            >
              <path
                fill="currentColor"
                d="M8 0.5l1.25 5.25L14.5 7 9.25 8.25 8 13.5 6.75 8.25 1.5 7l5.25-1.25z"
              />
            </svg>
          ) : null}
        </span>
        <div className="animate-splash-word text-[30px] font-semibold tracking-[-0.03em] md:text-display">
          Amorae
        </div>
        <div className="animate-splash-tag text-support text-stone">
          {season?.kind === "christmastide" && season.day === 1
            ? "Merry Christmas."
            : "Two hearts, one faith."}
        </div>
      </div>
      <div
        role="status"
        className="flex shrink-0 animate-splash-wait flex-col items-center gap-3.5 pb-[74px]"
      >
        <div className="h-0.5 w-10 animate-breathe rounded-full bg-plum" />
        <div className="text-support text-stone">
          {slow ? "Still opening. This is taking longer than usual." : label}
        </div>
      </div>
    </div>
  );
}

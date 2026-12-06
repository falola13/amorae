"use client";

import { type ReactNode, useEffect } from "react";

import { cx } from "@/components/ui/cx";
import { adventTheme, type Season, seasonCount, seasonName } from "./derive";
import { SeasonStar, SnowScene } from "./decor";
import { useSeason } from "./hooks";
import { readingFor } from "./readings";

/**
 * Mounted once in the app shell. Through the season it sets `data-season` on
 * <html> (globals.css carries the colours, so no screen has to know) and puts
 * the seasonal mark in the browser tab. The anniversary's own colours sit
 * after these in the stylesheet, so its one day still wins.
 */
export function SeasonTheme() {
  const kind = useSeason()?.kind;
  useEffect(() => {
    if (!kind) return;
    const root = document.documentElement;
    root.dataset.season = kind;
    // Browsers take the last icon that fits, and Next's metadata icons can
    // land in <head> after this runs, so it keeps itself after them.
    const head = document.head;
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.type = "image/svg+xml";
    icon.href = kind === "advent" ? "/icons/favicon-advent.svg" : "/icons/favicon-christmas.svg";
    const keepLast = () => {
      const icons = head.querySelectorAll('link[rel~="icon"]');
      const last = icons[icons.length - 1];
      if (last === icon) return;
      if (last) last.after(icon);
      else head.appendChild(icon);
    };
    keepLast();
    const watch = new MutationObserver(keepLast);
    watch.observe(head, { childList: true });
    return () => {
      watch.disconnect();
      delete root.dataset.season;
      icon.remove();
    };
  }, [kind]);
  return null;
}

/**
 * The season's small mark. Advent is four candles, one more lit each week;
 * from Christmas Day it is a star. Never the logo: it sits beside it.
 */
export function SeasonMark({
  season,
  tone = "season",
  className,
}: {
  season: Season;
  /** "inherit" takes the colour it sits on, for use on a filled card. */
  tone?: "season" | "inherit";
  className?: string;
}) {
  if (season.kind === "christmastide") {
    return <ChristmasMark className={cx(tone === "season" && "text-gold", className)} />;
  }
  return (
    <svg
      width="22"
      height="16"
      viewBox="0 0 22 16"
      aria-hidden="true"
      className={cx("shrink-0", tone === "season" && "text-season", className)}
    >
      {[0, 1, 2, 3].map((i) => {
        const x = 1.5 + i * 5.25;
        const lit = i < season.week;
        return (
          <g key={i}>
            {lit ? (
              <path
                fill="var(--color-gold)"
                d={`M${x + 1.5} 0.8c1.1 1.3 1.6 2.2 1.6 3a1.6 1.6 0 0 1-3.2 0c0-.8.5-1.7 1.6-3z`}
              />
            ) : null}
            <rect
              x={x + 0.35}
              y={6.85}
              width={2.3}
              height={8.3}
              rx={0.4}
              fill={lit ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth={0.9}
            />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Christmas's own star, with no season to ask: a December in Our story was
 * Christmas whether or not it is Christmas while you read it.
 */
export function ChristmasMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cx("shrink-0", className)}
    >
      <path
        fill="currentColor"
        d="M8 0.5l1.25 5.25L14.5 7 9.25 8.25 8 13.5 6.75 8.25 1.5 7l5.25-1.25z"
      />
      <circle cx="8" cy="15" r="0.9" fill="currentColor" />
    </svg>
  );
}

/** The small capitals the season speaks in: evergreen through Advent, gold
 *  from Christmas Day, on a wash of its own colour. */
export function SeasonLabel({ children }: { children: ReactNode }) {
  return (
    <span className="lining self-start rounded-full bg-season/10 px-2.5 py-1 text-micro uppercase text-season">
      {children}
    </span>
  );
}

/**
 * Where this week sits in the season, for the screen that is only about this
 * week's prayers. Home carries the day's reading; this carries the week, and
 * through Advent its candle's word.
 */
export function SeasonWeek({ season }: { season: Season }) {
  if (season.kind === "advent") {
    return <SeasonLabel>{`${seasonName(season)} · ${adventTheme(season.week)}`}</SeasonLabel>;
  }
  // The named days say their own name; the rest count, as the card does.
  const named = seasonName(season) !== "Christmastide";
  return <SeasonLabel>{named ? seasonName(season) : seasonCount(season)}</SeasonLabel>;
}

/**
 * Under Home's masthead, ruled in like the birthday countdowns: through
 * Advent the days left to Christmas, from Christmas Day the day itself. The
 * fir sprig sits at its right.
 */
export function SeasonCountdown({ season }: { season: Season }) {
  let big: ReactNode;
  let title: string;
  let sub: ReactNode;
  if (season.kind === "advent") {
    const n = season.daysToChristmas;
    big = (
      <span className="lining shrink-0 text-center font-text text-[56px] font-light leading-none">
        {n}
      </span>
    );
    title = n === 1 ? "day to Christmas" : "days to Christmas";
    sub = (
      <>
        <SeasonMark season={season} tone="inherit" />
        Week {season.week} of Advent
      </>
    );
  } else {
    const named = seasonName(season) !== "Christmastide";
    big = <SeasonMark season={season} tone="inherit" className="h-11 w-11 shrink-0" />;
    title = named ? seasonName(season) : seasonCount(season);
    sub = season.day === 1 ? "Merry Christmas" : named ? seasonCount(season) : "Christmastide";
  }
  return (
    <div
      className="relative mt-5 overflow-hidden rounded-[22px] px-5 pb-[66px] pt-6"
      style={{
        backgroundColor: "var(--season-fill)",
        color: "var(--season-on-fill)",
      }}
    >
      {/* A hairline of gold inside the edge: the thread the anniversary uses,
          borrowed for the season's one card. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[5px] rounded-[17px] border border-gold opacity-30"
      />
      <SeasonStar className="right-4 top-4" />
      <div className="relative flex min-h-[58px] items-center gap-4 pr-7">
        {big}
        <span aria-hidden="true" className="h-12 w-px shrink-0 bg-current opacity-25" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-text text-[20px] leading-tight">{title}</span>
          <span className="flex items-center gap-2 text-support opacity-80">{sub}</span>
        </span>
      </div>
      <SnowScene />
    </div>
  );
}

/**
 * Today's reading, at the top of Today's prayer: a passage to read together
 * and one thing to pray about. Quiet, not raised: the raised leaf stays the
 * thing someone is waiting on.
 */
export function SeasonReading({ season }: { season: Season }) {
  const r = readingFor(season);
  const label =
    season.kind === "advent" ? `Today in Advent · ${adventTheme(season.week)}` : seasonName(season);
  return (
    <div className="mt-1 flex flex-col items-start gap-1.5 border-b border-line pb-5">
      <SeasonLabel>{label}</SeasonLabel>
      <p className="m-0 font-text text-bodylg leading-[1.45] text-ink" data-selectable>
        {r.prayer}
      </p>
      <span className="lining text-support text-stone">Read {r.passage}</span>
    </div>
  );
}

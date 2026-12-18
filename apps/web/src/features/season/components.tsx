"use client";

import { type ReactNode, useEffect } from "react";

import { cx } from "@/components/ui/cx";
import { adventTheme, type Season, seasonCount, seasonName } from "./derive";
import { Odometer } from "@/components/ui/motion";
import { SeasonStar, SnowScene } from "./decor";
import { AdventCandles, OliveBranch, Sunrise, ValentineHearts } from "./scenes";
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
    if (kind !== "advent" && kind !== "christmastide") {
      return () => {
        delete root.dataset.season;
      };
    }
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
  const ink = tone === "season" && "text-[color:var(--season-text)]";
  if (season.kind === "christmastide") {
    return (
      <ChristmasMark
        className={cx(tone === "season" && "text-[color:var(--season-stitch)]", className)}
      />
    );
  }
  if (season.kind === "valentine") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        aria-hidden="true"
        className={cx("shrink-0", ink, className)}
      >
        <path
          fill="currentColor"
          d="M8 14.2S1.5 10.3 1.5 5.6A3.4 3.4 0 0 1 8 4.1a3.4 3.4 0 0 1 6.5 1.5c0 4.7-6.5 8.6-6.5 8.6z"
        />
      </svg>
    );
  }
  if (season.kind === "holyweek") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        aria-hidden="true"
        className={cx("shrink-0", ink, className)}
      >
        <path d="M8 1.5v13M4 5.5h8" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      </svg>
    );
  }
  if (season.kind === "easter") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        aria-hidden="true"
        className={cx("shrink-0", ink, className)}
      >
        <path d="M3 11.5a5 5 0 0 1 10 0z" fill="currentColor" />
        <path
          d="M8 2.5v2M2.6 5.6l1.4 1.2M13.4 5.6 12 6.8M1 13.5h14"
          stroke="currentColor"
          strokeWidth={1.4}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width="22"
      height="16"
      viewBox="0 0 22 16"
      aria-hidden="true"
      className={cx("shrink-0", ink, className)}
    >
      {[0, 1, 2, 3].map((i) => {
        const x = 1.5 + i * 5.25;
        const lit = i < season.week;
        return (
          <g key={i}>
            {lit ? (
              <path
                fill="var(--season-stitch)"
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
    <span className="lining inline-flex items-center gap-1.5 self-start rounded-[15px] bg-[var(--season-soft)] px-3 py-1.5 text-micro uppercase text-[color:var(--season-text)]">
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
  const { big, title, sub } = cardWords(season);
  return (
    <div
      className="relative mt-5 overflow-hidden rounded-card px-[22px] pb-[92px] pt-6 shadow-pebble animate-rise"
      style={{ backgroundColor: "var(--season-fill)", color: "var(--season-on-fill)" }}
    >
      {/* A hairline of the season's thread inside the edge. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[6px] rounded-[20px] border opacity-35"
        style={{ borderColor: "var(--season-stitch)" }}
      />
      <div className="relative flex min-h-[58px] items-center gap-4">
        {big}
        <span aria-hidden="true" className="h-12 w-px shrink-0 bg-current opacity-25" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-text text-[21px] font-[480] leading-tight tracking-[-0.01em]">
            {title}
          </span>
          <span className="flex items-center gap-2 text-support opacity-85">{sub}</span>
        </span>
      </div>
      <SeasonScene season={season} />
    </div>
  );
}

function SeasonScene({ season }: { season: Season }) {
  switch (season.kind) {
    case "advent":
      return <AdventCandles week={season.week} />;
    case "christmastide":
      return (
        <>
          <SeasonStar className="right-5 top-5" />
          <SnowScene />
        </>
      );
    case "valentine":
      return <ValentineHearts />;
    case "holyweek":
      return <OliveBranch />;
    case "easter":
      return <Sunrise />;
  }
}

const Count = ({ n }: { n: number }) => (
  <span className="shrink-0 text-center font-text text-[56px] font-[380] leading-none">
    <Odometer value={n} />
  </span>
);

/** What the season's card says: a number when there is one to wait for, the mark when the day has come. */
function cardWords(season: Season): { big: ReactNode; title: string; sub: ReactNode } {
  const mark = <SeasonMark season={season} tone="inherit" className="h-11 w-11 shrink-0" />;
  switch (season.kind) {
    case "advent": {
      const n = season.daysToChristmas;
      return {
        big: <Count n={n} />,
        title: n === 1 ? "day to Christmas" : "days to Christmas",
        sub: `Week ${season.week} of Advent · ${adventTheme(season.week)}`,
      };
    }
    case "christmastide": {
      const name = seasonName(season);
      const named = name !== "Christmastide";
      const sub =
        season.day === 1
          ? "Merry Christmas to you both"
          : name === "New Year’s Eve"
            ? "The last night of the year, together"
            : name === "New Year’s Day"
              ? "Here’s to the year ahead"
              : named
                ? seasonCount(season)
                : "Christmastide";
      return { big: mark, title: named ? name : seasonCount(season), sub };
    }
    case "valentine":
      return season.daysToFourteenth === 0
        ? { big: mark, title: "Valentine’s Day", sub: "Love is patient, love is kind" }
        : {
            big: <Count n={season.daysToFourteenth} />,
            title:
              season.daysToFourteenth === 1 ? "day to the fourteenth" : "days to the fourteenth",
            sub: "Valentine’s week",
          };
    case "holyweek":
      return { big: mark, title: seasonName(season), sub: seasonCount(season) };
    case "easter":
      return { big: mark, title: seasonName(season), sub: seasonCount(season) };
  }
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

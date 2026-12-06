"use client";

import type { CSSProperties } from "react";

import { cx } from "@/components/ui/cx";

/* The season's drawn things: a sprig of fir, the garland on the tab bar, and
   the snow over Home's header. Line drawings in the mark's own stroke, in the
   season's evergreen and gold, with cranberry only for the baubles. */

/**
 * The small winter country along the foot of the season's filled card: a far
 * drift, a house with its light on and three firs standing in the snow, then
 * a near drift drawn over their feet so they sit *in* it rather than on it.
 *
 * The drifts stretch to any width; the house and the firs keep their shape,
 * so they are a separate drawing rather than one squashed with them.
 */
function Drift({ className, d }: { className?: string; d: string }) {
  return (
    <svg
      viewBox="0 0 300 24"
      preserveAspectRatio="none"
      className={cx("absolute inset-x-0 block w-full", className)}
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
}

export function SnowScene({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "pointer-events-none absolute inset-x-0 bottom-0 h-[62px] text-[color:var(--season-drift)]",
        className,
      )}
    >
      <Drift
        className="bottom-[22px] h-[26px] opacity-50"
        d="M0 17c44-13 74 6 118 1s66-14 104-9 44 15 78 6v28H0Z"
      />
      <svg
        width="146"
        height="44"
        viewBox="0 0 146 44"
        className="absolute bottom-[14px] right-4 text-[color:var(--season-scene)]"
      >
        <g fill="currentColor">
          {/* Firs, two tiers each, so they read as trees and not arrowheads. */}
          <path d="M14 4l8 16H6zM14 14l10 18H4z" />
          <path d="M126 10l6 12h-12zM126 18l8 15h-16z" />
          <path d="M103 14l5 10h-10zM103 21l7 13h-14z" />
          {/* The house: a gable, a chimney, and snow lying on the roof. */}
          <path d="M44 20L66 4l22 16v2H44z" />
          <path d="M74 7h6v7h-6z" />
          <rect x="49" y="21" width="34" height="14" rx="1" />
        </g>
        {/* One lit window. A fixed warm amber in both themes: it is a light. */}
        <rect x="61" y="24" width="10" height="11" rx="1.5" fill="#f2c479" />
        <path d="M66 24v11M61 29.5h10" stroke="var(--season-fill)" strokeWidth={1.2} />
      </svg>
      <Drift
        className="bottom-0 h-[24px]"
        d="M0 15c38-12 66 5 102 1s62-13 100-8 56 14 98 5v26H0Z"
      />
    </div>
  );
}

/** The star over the scene, in the card's top corner. */
export function SeasonStar({ className }: { className?: string }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 26 26"
      aria-hidden="true"
      className={cx("absolute text-[color:var(--season-scene)]", className)}
    >
      <path
        fill="currentColor"
        d="M13 0c.7 6.4 2.9 9.3 13 10.4-10.1 1.1-12.3 4-13 10.4-.7-6.4-2.9-9.3-13-10.4C10.1 9.3 12.3 6.4 13 0z"
        opacity={0.9}
      />
    </svg>
  );
}

/**
 * The garland along the top of the tab bar. It hangs from the middle of each
 * tab (the bookmark ribbon is the hook) and swags between them, so the
 * baubles fall in the gaps between the icons and never on one.
 */
export function Garland({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-0 h-4">
      {Array.from({ length: count - 1 }, (_, i) => (
        <div
          key={i}
          className="absolute top-0 h-4"
          style={{ left: `${((i + 0.5) / count) * 100}%`, width: `${100 / count}%` }}
        >
          <svg
            width="100%"
            height="12"
            viewBox="0 0 100 12"
            preserveAspectRatio="none"
            className="block overflow-visible text-season"
          >
            <path
              d="M0 0Q50 15.5 100 0"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.6}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {/* The tinsel: a gold thread wound through the green. */}
            <path
              d="M0 0Q50 15.5 100 0"
              fill="none"
              stroke="var(--color-gold)"
              strokeWidth={1.2}
              strokeDasharray="1.5 3.5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            className="absolute left-1/2 top-[7px] h-[7px] w-[7px] -translate-x-1/2 rounded-full"
            style={{ background: i % 2 ? "var(--color-gold)" : "var(--color-berry)" }}
          />
        </div>
      ))}
    </div>
  );
}

// Fixed, not random: the same snow on every render and on the server.
const FLAKES = [
  { left: 2, size: 3.5, delay: 11.4, duration: 14, drift: 14, star: false },
  { left: 6, size: 7, delay: 0.9, duration: 15, drift: -14, star: true },
  { left: 10, size: 3.5, delay: 7.0, duration: 15, drift: -10, star: false },
  { left: 15, size: 2.5, delay: 1.0, duration: 14, drift: -14, star: false },
  { left: 19, size: 8, delay: 1.1, duration: 14, drift: -14, star: true },
  { left: 23, size: 5, delay: 1.5, duration: 12, drift: 14, star: false },
  { left: 27, size: 5, delay: 11.4, duration: 15, drift: 10, star: false },
  { left: 31, size: 10, delay: 0.6, duration: 12, drift: -14, star: true },
  { left: 35, size: 5, delay: 10.3, duration: 13, drift: 7, star: false },
  { left: 40, size: 3, delay: 6.5, duration: 15, drift: -7, star: false },
  { left: 44, size: 8, delay: 1.2, duration: 15, drift: 14, star: true },
  { left: 48, size: 3, delay: 4.5, duration: 15, drift: 14, star: false },
  { left: 52, size: 2.5, delay: 6.8, duration: 15, drift: -10, star: false },
  { left: 56, size: 10, delay: 8.2, duration: 14, drift: -7, star: true },
  { left: 60, size: 4, delay: 7.0, duration: 14, drift: -7, star: false },
  { left: 65, size: 3.5, delay: 3.0, duration: 12, drift: 14, star: false },
  { left: 69, size: 8, delay: 1.0, duration: 13, drift: 10, star: true },
  { left: 73, size: 4, delay: 10.5, duration: 16, drift: 7, star: false },
  { left: 77, size: 3.5, delay: 7.3, duration: 11, drift: -14, star: false },
  { left: 81, size: 10, delay: 2.0, duration: 13, drift: -10, star: true },
  { left: 85, size: 4, delay: 5.1, duration: 16, drift: -14, star: false },
  { left: 90, size: 5, delay: 6.9, duration: 18, drift: -7, star: false },
  { left: 94, size: 9, delay: 8.3, duration: 15, drift: 7, star: true },
  { left: 98, size: 5, delay: 9.6, duration: 11, drift: -14, star: false },
];

function Flake({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" className="block">
      <g stroke="currentColor" strokeWidth={1.2} strokeLinecap="round">
        <path d="M6 0.8v10.4M1.5 3.4l9 5.2M1.5 8.6l9-5.2" />
      </g>
    </svg>
  );
}

/**
 * A little snow over Home's header: a dozen slow flakes behind the names,
 * fading before they reach anything you read. None at all when the phone
 * asks for less motion.
 */
export function Snowfall({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("pointer-events-none overflow-hidden motion-reduce:hidden", className)}
    >
      {FLAKES.map((f) => (
        <span
          key={f.left}
          className="absolute top-0 block text-snow opacity-0"
          style={
            {
              left: `${f.left}%`,
              animation: `amorae-snow ${f.duration}s linear ${f.delay}s infinite`,
              "--drift": `${f.drift}px`,
            } as CSSProperties
          }
        >
          {f.star ? (
            <Flake size={f.size} />
          ) : (
            <span
              className="block rounded-full bg-current"
              style={{ width: f.size, height: f.size }}
            />
          )}
        </span>
      ))}
    </div>
  );
}

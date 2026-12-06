"use client";

import type { CSSProperties } from "react";

import { cx } from "@/components/ui/cx";

/* The season's drawn things: a sprig of fir, the garland on the tab bar, and
   the snow over Home's header. Line drawings in the mark's own stroke, in the
   season's evergreen and gold, with cranberry only for the baubles. */

// A fir sprig along a gentle curve, needles angled forward like a real one.
// Worked out once, not per render.
const SPRIG = (() => {
  const p0 = [4, 38];
  const c = [32, 34];
  const p1 = [74, 10];
  const at = (t: number) => [
    (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t ** 2 * p1[0],
    (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t ** 2 * p1[1],
  ];
  const tangent = (t: number) => {
    const dx = 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
    const dy = 2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
    const len = Math.hypot(dx, dy);
    return [dx / len, dy / len];
  };
  const r = (n: number) => Math.round(n * 10) / 10;
  const needles: string[] = [];
  for (let t = 0.06; t < 0.99; t += 0.055) {
    const [x, y] = at(t);
    const [tx, ty] = tangent(t);
    const len = 7 - 3 * t;
    for (const side of [1, -1]) {
      // 50° off the stem, leaning towards the tip.
      const a = (side * 50 * Math.PI) / 180;
      const nx = tx * Math.cos(a) - ty * Math.sin(a);
      const ny = tx * Math.sin(a) + ty * Math.cos(a);
      needles.push(`M${r(x)} ${r(y)}l${r(nx * len)} ${r(ny * len)}`);
    }
  }
  const hang = (t: number, drop: number) => {
    const [x, y] = at(t);
    return { x: r(x), y: r(y), to: r(y + drop) };
  };
  return {
    stem: `M${p0[0]} ${p0[1]}Q${c[0]} ${c[1]} ${p1[0]} ${p1[1]}`,
    needles: needles.join(""),
    berry: hang(0.36, 9),
    gold: hang(0.68, 7),
  };
})();

export function FirSprig({ className }: { className?: string }) {
  const { stem, needles, berry, gold } = SPRIG;
  return (
    <svg
      width="78"
      height="52"
      viewBox="0 0 78 52"
      aria-hidden="true"
      className={cx("shrink-0 text-season", className)}
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path d={stem} strokeWidth={1.4} />
        <path d={needles} strokeWidth={1.1} opacity={0.85} />
        <path d={`M${berry.x} ${berry.y}V${berry.to}`} strokeWidth={0.7} />
        <path d={`M${gold.x} ${gold.y}V${gold.to}`} strokeWidth={0.7} />
      </g>
      <circle cx={berry.x} cy={berry.to + 3.4} r={3.4} fill="var(--color-berry)" />
      <circle cx={gold.x} cy={gold.to + 2.8} r={2.8} fill="var(--color-gold)" />
      <circle cx={berry.x - 1.1} cy={berry.to + 2.3} r={0.8} fill="#fff" opacity={0.55} />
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

/**
 * The snow line along the foot of the season's filled card: a drift with a
 * few firs standing in it. The drift stretches to any width; the firs keep
 * their shape, so they are drawn separately rather than squashed with it.
 */
export function SnowCap({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "pointer-events-none absolute inset-x-0 bottom-0 text-[color:var(--season-drift)]",
        className,
      )}
    >
      <svg
        viewBox="0 0 300 30"
        preserveAspectRatio="none"
        className="block h-[26px] w-full"
      >
        <path d="M0 19c36-11 62 5 97 1s63-15 101-10 59 16 102 8v32H0Z" fill="currentColor" />
      </svg>
      <svg
        width="62"
        height="26"
        viewBox="0 0 62 26"
        className="absolute bottom-[11px] right-5"
      >
        <g fill="currentColor" opacity={0.92}>
          <path d="M12 2l7 15H5z" />
          <path d="M31 6l5.5 11h-11z" />
          <path d="M50 0l8 17H42z" />
        </g>
      </svg>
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

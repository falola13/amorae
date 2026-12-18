"use client";

import { useId, type CSSProperties } from "react";

import { cx } from "@/components/ui/cx";

/* Each season's one drawing, for the foot of its card on Home. Line work in
   a single 1.4 stroke, in the card's own ink, with the season's thread for
   the one warm thing (a flame, the sun). Decoration only: hidden from screen
   readers, never under a finger, and drawn into space the card already
   reserves, so nothing moves when it appears. Each plays once, then rests;
   candle flames are the only thing that keeps moving, and each at its own
   pace. Reduced motion shows the finished drawing (globals.css). */

const LINE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Frame({
  className,
  viewBox,
  children,
  style,
}: {
  className?: string;
  viewBox: string;
  children: React.ReactNode;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={viewBox}
      className={cx("pointer-events-none absolute bottom-0 right-3 h-[86px]", className)}
      style={style}
    >
      {children}
    </svg>
  );
}

/** A line drawn on, once, after `delay` seconds. */
const draw = (len: number, delay = 0): CSSProperties => ({
  strokeDasharray: len,
  animation: `draw-on 1.4s cubic-bezier(.45,0,.2,1) ${delay}s both`,
  ["--len" as string]: len,
});

/** Advent: the four weeks as four flames, no candles drawn under them; the
 *  photograph on the page is the illustration, so the card keeps to a mark.
 *  Lit weeks burn gold (the third, Gaudete, rose), the rest wait as a line. */
export function AdventCandles({ week }: { week: 1 | 2 | 3 | 4 }) {
  // A flame that leans a little, as a real one does, over a wick.
  const FLAME =
    "M0.4 -17C2.6 -12.6 6 -9.6 6 -5C6 -1.2 3.4 1.4 0 1.4S-6 -1.2-6 -5C-6 -8.6-3.2 -10.4-1.4 -13.4C-0.8 -14.5-0.2 -15.6 0.4 -17z";
  const glow = useId();
  return (
    <Frame viewBox="0 0 100 34" className="w-[100px]">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#F6D58E" stopOpacity="0.45" />
          <stop offset="1" stopColor="#F6D58E" stopOpacity="0" />
        </radialGradient>
      </defs>
      {[0, 1, 2, 3].map((i) => {
        const lit = i < week;
        const tone = i === 2 ? "#E9B4C6" : "#E9B867";
        return (
          <g key={i} transform={`translate(${14 + i * 24} 26)`}>
            <path
              d="M0 1.6v4"
              stroke="currentColor"
              strokeWidth={1.2}
              strokeLinecap="round"
              opacity={0.55}
            />
            {lit ? (
              <g
                style={{
                  transformBox: "fill-box",
                  transformOrigin: "50% 100%",
                  animation: `flicker ${2.4 + i * 0.41}s ease-in-out ${i * 0.3}s infinite`,
                }}
              >
                <circle r={13} cy={-6} fill={`url(#${glow})`} />
                <path d={FLAME} fill={tone} />
                <ellipse cy={-2.6} rx={2} ry={3.4} fill="#FFF6E3" opacity={0.9} />
              </g>
            ) : (
              <path d={FLAME} fill="none" stroke="currentColor" strokeWidth={1} opacity={0.35} />
            )}
          </g>
        );
      })}
    </Frame>
  );
}

/** Valentine's week: two hearts drawn in one line, the second leaning on the first. */
export function ValentineHearts() {
  return (
    <Frame viewBox="0 0 110 86" className="w-[110px]">
      <path
        {...LINE}
        d="M40 74s-22-13-22-29a12 12 0 0 1 22-7 12 12 0 0 1 22 7c0 16-22 29-22 29z"
        style={draw(130, 0.2)}
      />
      <path
        {...LINE}
        stroke="var(--season-stitch)"
        d="M74 66s-17-10-17-23a9.5 9.5 0 0 1 17-5.6A9.5 9.5 0 0 1 91 43c0 13-17 23-17 23z"
        style={draw(105, 0.9)}
      />
    </Frame>
  );
}

/** Holy Week: an olive branch, for the road into Jerusalem and the garden. */
export function OliveBranch() {
  const leaves: [number, number, number][] = [
    [30, 64, -35],
    [42, 52, 30],
    [54, 46, -30],
    [66, 36, 28],
    [78, 30, -26],
    [90, 20, 24],
  ];
  return (
    <Frame viewBox="0 0 112 86" className="w-[112px] opacity-90">
      <path {...LINE} d="M14 80C40 66 70 44 100 14" style={draw(120, 0.1)} />
      {leaves.map(([x, y, r], i) => (
        <ellipse
          key={i}
          cx={x}
          cy={y}
          rx={8}
          ry={3.2}
          {...LINE}
          strokeWidth={1.2}
          transform={`rotate(${r} ${x} ${y})`}
          style={{ animation: `fade-in .5s ease-out ${0.5 + i * 0.12}s both` }}
        />
      ))}
      <circle cx={60} cy={56} r={2.6} fill="currentColor" opacity={0.6} />
    </Frame>
  );
}

/** Easter: the sun coming up over the hill, once, and staying up. */
export function Sunrise() {
  return (
    <Frame viewBox="0 0 120 86" className="w-[120px]">
      <defs>
        <clipPath id="easter-horizon">
          <rect x="0" y="0" width="120" height="72" />
        </clipPath>
      </defs>
      <g clipPath="url(#easter-horizon)">
        <g style={{ animation: "sun-rise 1.6s cubic-bezier(.2,.7,.2,1) .2s both" }}>
          <circle cx={62} cy={62} r={15} fill="var(--season-stitch)" />
          {[-60, -30, 0, 30, 60].map((a) => (
            <path
              key={a}
              {...LINE}
              stroke="var(--season-stitch)"
              d="M62 40v-9"
              transform={`rotate(${a} 62 62)`}
            />
          ))}
        </g>
      </g>
      <path {...LINE} d="M4 72c26-9 44-9 58-4s34 6 54-2" />
      {/* the empty tomb, a small dark mouth in the hill */}
      <path {...LINE} strokeWidth={1.2} d="M92 70.5a5 5 0 0 1 10 0" opacity={0.8} />
    </Frame>
  );
}

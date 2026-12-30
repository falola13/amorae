"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import type { BirthdayPhoto } from "@/lib/api/types";
import { PRINT_LEAVE, PRINT_LINGER, printTime } from "./derive";
import { STAGE_TEXT } from "./film";

/** How each print happens to land: degrees, then a nudge in vw and vh. */
const LANDINGS = [
  [-3, -1, 0],
  [2.5, 2, -1],
  [-1.5, -2, 1.5],
  [3.5, 1, -1.5],
  [-2.5, 2, 1],
  [1.5, -2, -0.5],
  [-3.5, 0, 1.5],
  [2, 1.5, 0],
] as const;

/** Where each print is dealt from: across in vw, down in vh, and its turn in
 *  degrees. Six to the landings' eight, so the same pairing is a long way off. */
const DEALS = [
  [0, -7, 5],
  [10, -5, -6],
  [-10, -4, 6],
  [7, 6, 4],
  [-8, 5, -5],
  [0, -8, -4],
] as const;

/** Light drifting over the table: where (in %), how big (px), how bright,
 *  how long one drift takes and how late it starts (s), and its lean (vw). */
const MOTES = [
  [8, 22, 3, 0.7, 9, 0, 2],
  [86, 16, 2, 0.6, 11, 1.4, -2],
  [18, 84, 2, 0.55, 10, 2.6, 3],
  [74, 88, 3, 0.7, 8, 0.8, -3],
  [47, 9, 2, 0.5, 12, 3.4, 1],
  [93, 58, 2, 0.6, 9, 4.2, -2],
  [4, 61, 3, 0.65, 11, 5.1, 2],
  [61, 95, 2, 0.5, 10, 1.9, 1],
  [30, 13, 2, 0.6, 9, 6.3, -1],
  [68, 7, 3, 0.55, 12, 7.2, 2],
  [12, 42, 2, 0.5, 10, 3.9, 3],
  [89, 79, 2, 0.6, 8, 6.8, -2],
] as const;

/** What lifts off the table as a print lands: which way (degrees), how far
 *  (vmin), how big (px), and how long after the print starts to fall (s). */
const LIFTS = [
  [-96, 62, 5, 0.34],
  [-71, 70, 4, 0.4],
  [-118, 74, 4, 0.44],
  [-38, 64, 5, 0.38],
  [-146, 62, 6, 0.42],
  [84, 60, 4, 0.36],
  [108, 72, 5, 0.46],
  [62, 66, 4, 0.4],
  [18, 58, 5, 0.48],
  [164, 60, 4, 0.5],
  [-12, 54, 4, 0.52],
  [136, 68, 4, 0.44],
] as const;

/** How many are fetched at once: enough to keep ahead of the pile, few enough
 *  that the first ones aren't kept waiting by the last. */
const AT_ONCE = 4;
/** How deep the pile is drawn. What is under it has long been covered. */
const DEEP = 7;

/**
 * Fetches the opening's photographs before they are wanted, first ones
 * first, and hands back those that have arrived, in order. One that never
 * does is simply not in the pile: the opening doesn't wait, or show a gap.
 */
export function useArrived(photos: BirthdayPhoto[]): BirthdayPhoto[] {
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const urls = photos.map((p) => p.url).join("\n");
  useEffect(() => {
    if (!urls) return;
    let wanted = true;
    const queue = urls.split("\n");
    const fetchNext = () => {
      const url = queue.shift();
      if (!wanted || !url) return;
      const img = new Image();
      img.onload = () => {
        if (wanted) setArrived((s) => new Set(s).add(url));
        fetchNext();
      };
      img.onerror = fetchNext;
      img.src = url;
    };
    for (let i = 0; i < AT_ONCE; i++) fetchNext();
    return () => {
      wanted = false;
    };
  }, [urls]);
  return photos.filter((p) => arrived.has(p.url));
}

/**
 * The two of them, as printed photographs laid on the table one after the
 * other, each over the last. Prints rather than full-screen pictures, so a
 * landscape or a face at the edge is never cropped. A tap brings the next.
 *
 * `photos` may still be growing while they play: one that arrives late takes
 * its turn when it can, and the pile already down never reshuffles.
 */
export function Prints({
  photos,
  of,
  onDone,
}: {
  photos: BirthdayPhoto[];
  /** How many there are in all, arrived or not. */
  of: number;
  onDone: () => void;
}) {
  const [pile, setPile] = useState(() => photos.slice(0, 1));
  const upNext = photos.find((p) => !pile.some((q) => q.id === p.id));
  // The pile leaves as one, softly, and only then is it done with.
  const [leaving, setLeaving] = useState(false);
  const left = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (left.current) clearTimeout(left.current);
    },
    [],
  );
  const calm = useReducedMotion();
  const leave = () => {
    if (left.current) return;
    // Nothing fades under reduced motion, so there is nothing to wait for.
    if (calm) return onDone();
    setLeaving(true);
    left.current = setTimeout(onDone, PRINT_LEAVE);
  };
  const next = () => (upNext ? setPile([...pile, upNext]) : leave());

  // The latest `next`, so a photo arriving meanwhile doesn't restart the clock.
  const nextNow = useRef(next);
  useEffect(() => {
    nextNow.current = next;
  });
  // The last one is given longer: it is the one to be left looking at.
  const last = !upNext;
  useEffect(() => {
    const t = setTimeout(() => nextNow.current(), printTime(of) + (last ? PRINT_LINGER : 0));
    return () => clearTimeout(t);
  }, [pile.length, of, last]);

  return (
    <div className="absolute inset-0 animate-fade">
      <button
        type="button"
        onClick={next}
        aria-label={upNext ? "Next photo" : "Go on"}
        className={cx(
          "absolute inset-0 transition-[opacity,scale] duration-700 ease-out",
          leaving && "scale-[0.97] opacity-0",
        )}
      >
        {pile.map((p, i) => {
          const depth = pile.length - 1 - i;
          if (depth > DEEP) return null;
          const [fromX, fromY, fromTurn] = DEALS[i % DEALS.length];
          const [turn, x, y] = LANDINGS[i % LANDINGS.length];
          return (
            <span
              key={p.id}
              className={cx(
                "absolute inset-0 flex items-center justify-center pb-[4vh] transition-opacity duration-1000",
                depth === DEEP && "opacity-0",
              )}
              style={{ transform: `translate(${x}vw, ${y}vh) rotate(${turn}deg)` }}
            >
              <span
                className="block animate-print bg-[#fbf7f0] p-2.5 pb-9 shadow-[0_26px_60px_-18px_rgba(0,0,0,0.85)] md:p-3.5 md:pb-12"
                style={
                  {
                    "--px": `${fromX}vw`,
                    "--py": `${fromY}vh`,
                    "--pr": `${fromTurn}deg`,
                  } as CSSProperties
                }
              >
                {/* The photograph is never quite still, and the light crosses it once as it lands. */}
                <span className="print-photo">
                  {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
                  <img
                    src={p.url}
                    alt={`Photo ${i + 1} of ${of}`}
                    className="block h-auto max-h-[62vh] w-auto max-w-[78vw] md:max-w-[620px]"
                  />
                </span>
              </span>
            </span>
          );
        })}
        {/* Light, not things: it drifts across the table, and a little lifts as each print lands. */}
        <span aria-hidden="true" className="print-light">
          {MOTES.map(([x, y, size, glow, takes, late, lean], n) => (
            <i
              key={n}
              className="mote"
              style={
                {
                  left: `${x}%`,
                  top: `${y}%`,
                  width: size,
                  height: size,
                  animationDuration: `${takes}s`,
                  animationDelay: `${late}s`,
                  "--o": glow,
                  "--lean": `${lean}vw`,
                } as CSSProperties
              }
            />
          ))}
        </span>
        <span key={pile.length} aria-hidden="true" className="print-light">
          {LIFTS.map(([way, far, size, late], n) => (
            <i
              key={n}
              className="lift"
              style={
                {
                  width: size,
                  height: size,
                  animationDelay: `${late}s`,
                  "--way": `${way}deg`,
                  "--far": `${far}vmin`,
                } as CSSProperties
              }
            />
          ))}
        </span>
      </button>
      {/* A long pile needs a way past it, most of all the second time round. */}
      {of > 4 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-safe">
          <button
            type="button"
            onClick={leave}
            className={cx(STAGE_TEXT, "pointer-events-auto mb-3 w-auto animate-occasion-4 px-6")}
          >
            Skip the photos
          </button>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import type { BirthdayPhoto } from "@/lib/api/types";
import {
  PRINT_LEAVE,
  PRINT_LINGER,
  PRINT_SPREAD,
  SPREAD_FROM,
  printTime,
  spreadPlaces,
} from "./derive";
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
  [8, 22, 5, 0.95, 9, 0, 2],
  [86, 16, 4, 0.85, 11, 1.4, -2],
  [18, 84, 4, 0.8, 10, 2.6, 3],
  [74, 88, 5, 0.95, 8, 0.8, -3],
  [47, 9, 4, 0.8, 12, 3.4, 1],
  [93, 58, 4, 0.85, 9, 4.2, -2],
  [4, 61, 5, 0.9, 11, 5.1, 2],
  [61, 95, 4, 0.8, 10, 1.9, 1],
  [30, 13, 4, 0.85, 9, 6.3, -1],
  [68, 7, 5, 0.8, 12, 7.2, 2],
  [12, 42, 3, 0.8, 10, 3.9, 3],
  [89, 79, 4, 0.85, 8, 6.8, -2],
  [38, 91, 3, 0.75, 9, 0.4, -2],
  [96, 33, 5, 0.9, 10, 2.1, -3],
  [3, 9, 3, 0.75, 11, 4.7, 2],
  [55, 3, 4, 0.8, 9, 5.6, -1],
  [22, 66, 3, 0.7, 12, 1.1, 2],
  [80, 46, 3, 0.75, 10, 7.8, -2],
  [44, 78, 4, 0.8, 8, 3.1, 1],
  [70, 27, 3, 0.7, 11, 6.0, -1],
] as const;

/** What lifts off the table as a print lands: which way (degrees), how far
 *  (vmin), how big (px), and how long after the print starts to fall (s). */
const LIFTS = [
  [-96, 66, 7, 0.34],
  [-71, 74, 5, 0.4],
  [-118, 78, 6, 0.44],
  [-38, 68, 7, 0.38],
  [-146, 66, 8, 0.42],
  [84, 64, 6, 0.36],
  [108, 76, 7, 0.46],
  [62, 70, 5, 0.4],
  [18, 60, 6, 0.48],
  [164, 62, 6, 0.5],
  [-12, 56, 5, 0.52],
  [136, 72, 5, 0.44],
  [-84, 84, 4, 0.56],
  [-132, 86, 4, 0.6],
  [-54, 82, 5, 0.58],
  [96, 86, 4, 0.62],
  [40, 76, 4, 0.54],
  [-168, 70, 5, 0.5],
] as const;

/** How many are fetched at once: enough to keep ahead of the pile, few enough
 *  that the first ones aren't kept waiting by the last. */
const AT_ONCE = 4;
/** How deep the pile is seen. What is under it has long been covered, and
 *  waits there unseen for the last look at them all. */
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
 * The last stays longer, then the pile is spread out for one look at them
 * all before it leaves.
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
  // The one chosen to end on waits for the others, even when it arrives first.
  const waiting = photos.filter((p) => !pile.some((q) => q.id === p.id));
  const upNext = waiting.find((p) => !p.closing) ?? waiting[0];

  // Spread out for a last look: where each print lies then, by its id.
  const table = useRef<HTMLDivElement>(null);
  const prints = useRef(new Map<string, HTMLElement>());
  const [places, setPlaces] = useState<Record<string, { x: number; y: number; s: number }> | null>(
    null,
  );
  const spread = places !== null;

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
  const spreadOut = () => {
    const sizes = pile.map((p) => {
      const el = prints.current.get(p.id);
      return { w: el?.offsetWidth ?? 0, h: el?.offsetHeight ?? 0 };
    });
    const room = table.current;
    // A print that can't be measured can't be placed: better none than a wrong one.
    if (!room || sizes.some((z) => !z.w || !z.h)) return leave();
    const at = spreadPlaces(sizes, room.clientWidth, room.clientHeight);
    setPlaces(Object.fromEntries(pile.map((p, i) => [p.id, at[i]])));
  };
  const next = () => {
    if (spread) return leave();
    if (upNext) return setPile([...pile, upNext]);
    if (pile.length >= SPREAD_FROM) return spreadOut();
    leave();
  };

  // The latest `next`, so a photo arriving meanwhile doesn't restart the clock.
  const nextNow = useRef(next);
  useEffect(() => {
    nextNow.current = next;
  });
  // The last one is given longer: it is the one to be left looking at.
  const last = !upNext;
  useEffect(() => {
    const wait = spread ? PRINT_SPREAD : printTime(of) + (last ? PRINT_LINGER : 0);
    const t = setTimeout(() => nextNow.current(), wait);
    return () => clearTimeout(t);
  }, [pile.length, of, last, spread]);

  return (
    <div ref={table} className="absolute inset-0 animate-fade">
      <button
        type="button"
        onClick={next}
        aria-label={
          spread
            ? "Go on"
            : upNext
              ? "Next photo"
              : pile.length >= SPREAD_FROM
                ? "See them all"
                : "Go on"
        }
        className={cx(
          "absolute inset-0 transition-[opacity,scale] duration-700 ease-out",
          leaving && "scale-[0.97] opacity-0",
        )}
      >
        {pile.map((p, i) => {
          const depth = pile.length - 1 - i;
          const place = places?.[p.id];
          const [fromX, fromY, fromTurn] = DEALS[i % DEALS.length];
          const [turn, x, y] = LANDINGS[i % LANDINGS.length];
          return (
            <span
              key={p.id}
              className={cx(
                "absolute inset-0 flex items-center justify-center pb-[4vh] transition-[opacity,transform] duration-1000 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
                !place && depth >= DEEP && "opacity-0",
              )}
              style={
                place
                  ? {
                      transform: `translate(${place.x}px, ${place.y}px) rotate(${turn / 2}deg) scale(${place.s})`,
                      // One after the other, the way a hand would spread them.
                      transitionDelay: `${i * 30}ms`,
                    }
                  : { transform: `translate(${x}vw, ${y}vh) rotate(${turn}deg)` }
              }
            >
              <span
                ref={(el) => {
                  if (el) prints.current.set(p.id, el);
                  else prints.current.delete(p.id);
                }}
                className="relative block animate-print bg-[#fbf7f0] p-2.5 pb-9 shadow-[0_26px_60px_-18px_rgba(0,0,0,0.85)] md:p-3.5 md:pb-12"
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
                {/* Written on the white under it, the way one writes on a print. */}
                {p.caption ? (
                  <span className="print-caption absolute inset-x-2.5 bottom-0 flex h-9 items-center justify-center md:inset-x-3.5 md:h-12">
                    <span className="line-clamp-2 text-center font-text text-[13px] italic leading-4 text-[#3d322b] md:text-[15px] md:leading-5">
                      {p.caption}
                    </span>
                  </span>
                ) : null}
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
        <span key={`${pile.length}${spread ? "s" : ""}`} aria-hidden="true" className="print-light">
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

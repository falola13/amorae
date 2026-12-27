"use client";

import { useEffect, useRef, useState } from "react";

import { cx } from "@/components/ui/kit";
import type { BirthdayPhoto } from "@/lib/api/types";
import { printTime } from "./derive";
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
  const next = () => (upNext ? setPile([...pile, upNext]) : onDone());

  // The latest `next`, so a photo arriving meanwhile doesn't restart the clock.
  const nextNow = useRef(next);
  useEffect(() => {
    nextNow.current = next;
  });
  useEffect(() => {
    const t = setTimeout(() => nextNow.current(), printTime(of));
    return () => clearTimeout(t);
  }, [pile.length, of]);

  return (
    <div className="absolute inset-0 animate-fade">
      <button
        type="button"
        onClick={next}
        aria-label={upNext ? "Next photo" : "Go on"}
        className="absolute inset-0"
      >
        {pile.map((p, i) => {
          const depth = pile.length - 1 - i;
          if (depth > DEEP) return null;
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
              <span className="block animate-print bg-[#fbf7f0] p-2.5 pb-9 shadow-[0_26px_60px_-18px_rgba(0,0,0,0.85)] md:p-3.5 md:pb-12">
                {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
                <img
                  src={p.url}
                  alt={`Photo ${i + 1} of ${of}`}
                  className="block h-auto max-h-[62vh] w-auto max-w-[78vw] md:max-w-[620px]"
                />
              </span>
            </span>
          );
        })}
      </button>
      {/* A long pile needs a way past it, most of all the second time round. */}
      {of > 4 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-safe">
          <button
            type="button"
            onClick={onDone}
            className={cx(STAGE_TEXT, "pointer-events-auto mb-3 w-auto animate-occasion-4 px-6")}
          >
            Skip the photos
          </button>
        </div>
      ) : null}
    </div>
  );
}

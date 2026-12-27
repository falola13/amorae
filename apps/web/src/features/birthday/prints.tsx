"use client";

import { useEffect, useState } from "react";

import type { BirthdayPhoto } from "@/lib/api/types";
import { printTime } from "./derive";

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

/**
 * Fetches the opening's photographs before they are wanted, and hands back
 * those that have arrived, in order. One that never does is simply not in
 * the pile: the opening doesn't wait, or show a gap.
 */
export function useArrived(photos: BirthdayPhoto[]): BirthdayPhoto[] {
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const urls = photos.map((p) => p.url).join("\n");
  useEffect(() => {
    if (!urls) return;
    let wanted = true;
    for (const url of urls.split("\n")) {
      const img = new Image();
      img.onload = () => {
        if (wanted) setArrived((s) => new Set(s).add(url));
      };
      img.src = url;
    }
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
 */
export function Prints({ photos, onDone }: { photos: BirthdayPhoto[]; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const last = at >= photos.length - 1;
  const next = () => (last ? onDone() : setAt(at + 1));

  useEffect(() => {
    const t = setTimeout(() => (last ? onDone() : setAt((n) => n + 1)), printTime(photos.length));
    return () => clearTimeout(t);
  }, [at, last, onDone, photos.length]);

  return (
    <button
      type="button"
      onClick={next}
      aria-label={last ? "Go on" : "Next photo"}
      className="absolute inset-0 animate-fade"
    >
      {photos.slice(0, at + 1).map((p, i) => {
        const [turn, x, y] = LANDINGS[i % LANDINGS.length];
        return (
          <span
            key={p.id}
            className="absolute inset-0 flex items-center justify-center pb-[4vh]"
            style={{ transform: `translate(${x}vw, ${y}vh) rotate(${turn}deg)` }}
          >
            <span className="block animate-print bg-[#fbf7f0] p-2.5 pb-9 shadow-[0_26px_60px_-18px_rgba(0,0,0,0.85)] md:p-3.5 md:pb-12">
              {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
              <img
                src={p.url}
                alt={`Photo ${i + 1} of ${photos.length}`}
                className="block h-auto max-h-[62vh] w-auto max-w-[78vw] md:max-w-[620px]"
              />
            </span>
          </span>
        );
      })}
    </button>
  );
}

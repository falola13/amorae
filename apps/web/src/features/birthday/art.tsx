"use client";

import { useEffect, useRef } from "react";

import { useReducedMotion } from "@/components/ui/motion";

/**
 * The birthday's photograph behind the top of a screen (globals.css,
 * .occasion-art). Rendered as a direct child of the screen, beside the top
 * bar rather than inside <Main>, so it is placed against the screen itself:
 * Main slides in with a transform, which would otherwise carry the photo
 * with it. A negative layer of the screen's own stacking context, so it sits
 * on the paper and under everything else. Its presence alone also hides the
 * Christmas backdrop and turns the stock to linen (both in globals.css).
 *
 * Each rise of `peeks` gives the table a nudge: someone tried the gift.
 */
export function BirthdayArt({ peeks = 0 }: { peeks?: number }) {
  const table = useRef<HTMLDivElement>(null);
  const calm = useReducedMotion();
  useEffect(() => {
    if (!peeks || calm) return;
    const nudge = table.current?.animate?.(
      [0, -5, 5, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px) rotate(${x * 0.12}deg)` })),
      { duration: 480, easing: "ease-out" },
    );
    return () => nudge?.cancel();
  }, [peeks, calm]);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden md:overflow-visible"
    >
      <div ref={table}>
        <div className="occasion-art" />
      </div>
    </div>
  );
}

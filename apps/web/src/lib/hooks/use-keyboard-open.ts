"use client";

import { useEffect, useState } from "react";

const WRITING = "input, textarea, [contenteditable]";

/**
 * Whether the on-screen keyboard is up, for what should make room for it: a
 * bar at the foot would sit on top of it with the field squeezed between. On
 * an iPhone the visible part of the page shrinks and the page doesn't; on
 * Android both do (layout.tsx, interactive-widget), so there it is measured
 * against the tallest seen.
 */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let width = window.innerWidth;
    let tallest = window.innerHeight;
    const check = () => {
      // Turned on its side: a new shape, so a new tallest.
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight);
      const writing = document.activeElement?.matches(WRITING) ?? false;
      // Pinched closer, less shows without a keyboard.
      setOpen(writing && tallest - vv.height * vv.scale > 150);
    };
    // Moving between fields, or out of the last one, can come after the last
    // resize. The new field isn't the active one until the event is over.
    let timer: number | undefined;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 50);
    };
    vv.addEventListener("resize", check);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener("resize", check);
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return open;
}

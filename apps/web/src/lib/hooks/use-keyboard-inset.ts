"use client";

import { useEffect } from "react";

const FIELDS = "input, textarea, select, [contenteditable]";

/**
 * Publishes where the on-screen keyboard leaves room, on <html>: `--kb` is how
 * much of the foot of the page it covers, and `--kb-top` how far the phone has
 * slid the page up to show the field.
 *
 * Android Chrome shrinks the page for the keyboard (the viewport's
 * interactive-widget=resizes-content), so there both stay 0. iOS Safari never
 * does: the keyboard slides over a page that keeps its full height, and
 * anything pinned to the bottom, every sheet included, ends up underneath it.
 * The visual viewport is the only honest measure of what's still showing.
 *
 * Mounted once, in Providers.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const update = () => {
      // Pinched closer, less of the page shows but nothing covers it.
      const zoomed = vv.scale > 1.01;
      const hidden = window.innerHeight - vv.height;
      // Under ~80px is browser chrome settling, not a keyboard.
      const up = !zoomed && hidden > 80;
      const top = up ? Math.max(0, Math.min(vv.offsetTop, hidden)) : 0;
      root.style.setProperty("--kb", `${up ? Math.round(hidden - top) : 0}px`);
      root.style.setProperty("--kb-top", `${Math.round(top)}px`);
    };
    // A focused field inside something scrollable (a tall sheet) should end up
    // in view once the keyboard has taken its space.
    let timer: number | undefined;
    const reveal = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const el = document.activeElement;
        if (el?.matches(FIELDS)) el.scrollIntoView({ block: "nearest" });
      }, 300);
    };
    const onResize = () => {
      update();
      reveal();
    };
    update();
    vv.addEventListener("resize", onResize);
    vv.addEventListener("scroll", update);
    document.addEventListener("focusin", reveal);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener("resize", onResize);
      vv.removeEventListener("scroll", update);
      document.removeEventListener("focusin", reveal);
      root.style.removeProperty("--kb");
      root.style.removeProperty("--kb-top");
    };
  }, []);
}

/** A page that fills the screen, and only what the keyboard leaves of it. */
export const FILLS_SCREEN = {
  height: "calc(100dvh - var(--kb, 0px) - var(--kb-top, 0px))",
  marginTop: "var(--kb-top, 0px)",
  paddingTop: "var(--safe-top)",
} as const;

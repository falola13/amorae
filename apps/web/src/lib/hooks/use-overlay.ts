"use client";

import { useEffect, useRef } from "react";

import { closeOnBack } from "@/lib/pwa/back-guard";

// Counted, so closing one of two leaves the page held for the other.
let held = 0;

/** Keeps the page from scrolling under something laid over it. */
function holdPage(): () => void {
  // On <html>, not <body>: with `overflow-x` set on the root, a body's
  // `overflow` no longer reaches the viewport and holds nothing.
  const root = document.documentElement;
  if (held++ === 0) root.dataset.held = "";
  return () => {
    if (--held === 0) delete root.dataset.held;
  };
}

/**
 * A screen with something typed on it: Back asks before leaving, the same as
 * its own Cancel. An iPhone's edge swipe is easily made by accident.
 */
export function useAskBeforeBack(dirty: boolean, ask: () => void) {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => (dirty ? closeOnBack(() => latest.current()) : undefined), [dirty]);
}

/**
 * For anything that covers the page (a sheet, a dialog, a full-screen moment):
 * the page behind stays still, and the phone's Back closes it.
 */
export function useOverlay(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const release = holdPage();
    const stop = closeOnBack(() => close.current());
    return () => {
      stop();
      release();
    };
  }, [open]);
}

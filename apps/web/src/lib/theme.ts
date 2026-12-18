"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { DARK, KEY } from "./theme-boot";

/**
 * Light or night. The choice lives on this device only (two phones can read
 * differently), and "system" follows the phone. The page reads
 * `<html data-theme>`; globals.css keys every night value off it.
 */
export type ThemeChoice = "system" | "light" | "dark";

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const resolve = (c: ThemeChoice) =>
  c === "dark" || (c === "system" && window.matchMedia(DARK).matches) ? "dark" : "light";

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function paint(next: "dark" | "light", from?: { x: number; y: number }) {
  const root = document.documentElement;
  if (root.getAttribute("data-theme") === next) return;
  const flip = () => root.setAttribute("data-theme", next);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!from || calm || !doc.startViewTransition) return flip();
  // The night spreads out from where the finger was (globals.css, ink-wipe).
  root.style.setProperty("--wipe-x", `${from.x}px`);
  root.style.setProperty("--wipe-y", `${from.y}px`);
  doc.startViewTransition(flip);
}

/** The saved choice, and a setter that repaints (with the ink wipe when given a point). */
export function useTheme() {
  const choice = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readChoice,
    () => "system" as ThemeChoice,
  );

  // "system" keeps following the phone while the app is open.
  useEffect(() => {
    if (choice !== "system") return;
    const mq = window.matchMedia(DARK);
    const onChange = () => paint(resolve("system"));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [choice]);

  const setChoice = useCallback((next: ThemeChoice, from?: { x: number; y: number }) => {
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // Private mode: the choice lasts until the page closes, which is fine.
    }
    paint(resolve(next), from);
    emit();
  }, []);

  return { choice, setChoice };
}

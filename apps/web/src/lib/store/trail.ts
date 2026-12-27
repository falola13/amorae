"use client";

import { create } from "zustand";

// Where this visit has been, so a Back control can say where it leads. The
// browser keeps the history itself but won't tell a page what is in it.

interface TrailState {
  paths: string[];
  visit: (path: string) => void;
}

const KEEP = 30;

/** The trail after arriving at `path`: returning to the one before is a step back, not a new stop. */
export function step(paths: string[], path: string): string[] {
  if (paths.at(-1) === path) return paths;
  if (paths.at(-2) === path) return paths.slice(0, -1);
  return [...paths, path].slice(-KEEP);
}

/** The screen before `path`, whether or not `path` itself has been recorded yet. */
export function before(paths: string[], path: string): string | null {
  return (paths.at(-1) === path ? paths.at(-2) : paths.at(-1)) ?? null;
}

export const useTrail = create<TrailState>()((set) => ({
  paths: [],
  visit: (path) => set((s) => ({ paths: step(s.paths, path) })),
}));

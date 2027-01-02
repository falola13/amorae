"use client";

import { create } from "zustand";

import type { Idea } from "@/features/assist/api";

interface IdeaState {
  idea: Idea | null;
  /** Goes up with each one, so a form already open starts again from the new one. */
  turn: number;
  give: (idea: Idea) => number;
  clear: () => void;
}

/**
 * An idea on its way from the "+" menu to the form it fills in. Held in memory
 * and not in the address, which the browser would keep in its history.
 */
export const useIdea = create<IdeaState>()((set, get) => ({
  idea: null,
  turn: 0,
  give: (idea) => {
    const turn = get().turn + 1;
    set({ idea, turn });
    return turn;
  },
  clear: () => set({ idea: null }),
}));

/** The idea a form was opened with, if it is the one being carried. */
export function ideaFor(turn: string | null, kind: Idea["kind"]): Idea | undefined {
  const s = useIdea.getState();
  return s.idea?.kind === kind && turn === String(s.turn) ? s.idea : undefined;
}

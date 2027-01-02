"use client";

import { create } from "zustand";

interface AddMenuState {
  open: boolean;
  show: () => void;
  hide: () => void;
}

/** The add menu, which the shell holds and both menus (and an empty page) open. */
export const useAddMenu = create<AddMenuState>()((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));

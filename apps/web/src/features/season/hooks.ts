"use client";

import { useSyncExternalStore } from "react";

import { iso } from "@/lib/dates";
import { today } from "@/lib/today";
import { type Season, seasonOn } from "./derive";

// Per device, like the anniversary's opening: one of you can find it twee
// without turning it off for the other.
const KEY = "amorae.seasons";
const CHANGED = "amorae:seasons";

// When storage refuses (private mode), the choice still holds for this visit.
let unsaved: boolean | null = null;

function readOn(): boolean {
  if (unsaved !== null) return unsaved;
  try {
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** Whether this device shows the seasons. Off on the server, so nothing seasonal is rendered before hydration. */
export function useSeasonsOn(): boolean {
  return useSyncExternalStore(subscribe, readOn, () => false);
}

export function setSeasonsOn(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, "off");
    unsaved = null;
  } catch {
    unsaved = on;
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Today's season, or null when there isn't one or this device has turned them off. */
export function useSeason(todayIso: string = iso(today())): Season | null {
  const on = useSeasonsOn();
  return on ? seasonOn(todayIso) : null;
}

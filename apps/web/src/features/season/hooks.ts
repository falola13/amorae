"use client";

import { useSyncExternalStore } from "react";

import { iso } from "@/lib/dates";
import { today } from "@/lib/today";
import { type Season, seasonOn } from "./derive";

/**
 * An on/off choice kept on this device, like the anniversary's opening: one
 * of you can find it twee without turning it off for the other. On unless
 * turned off; off on the server, so nothing seasonal is rendered before
 * hydration.
 */
function deviceSwitch(key: string) {
  const changed = `amorae:${key}`;
  // When storage refuses (private mode), the choice still holds for this visit.
  let unsaved: boolean | null = null;

  const read = (): boolean => {
    if (unsaved !== null) return unsaved;
    try {
      return window.localStorage.getItem(key) !== "off";
    } catch {
      return true;
    }
  };
  const subscribe = (onChange: () => void) => {
    window.addEventListener("storage", onChange);
    window.addEventListener(changed, onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener(changed, onChange);
    };
  };
  const set = (on: boolean) => {
    try {
      if (on) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, "off");
      unsaved = null;
    } catch {
      unsaved = on;
    }
    window.dispatchEvent(new Event(changed));
  };
  const useValue = () => useSyncExternalStore(subscribe, read, () => false);
  return { use: useValue, set };
}

const seasons = deviceSwitch("amorae.seasons");
const snow = deviceSwitch("amorae.snow");

export const useSeasonsOn = seasons.use;
export const setSeasonsOn = seasons.set;
export const useSnowOn = snow.use;
export const setSnowOn = snow.set;

/** Today's season, or null when there isn't one or this device has turned them off. */
export function useSeason(todayIso: string = iso(today())): Season | null {
  const on = useSeasonsOn();
  return on ? seasonOn(todayIso) : null;
}

"use client";

import { useQuery } from "@tanstack/react-query";

import { keys } from "@/lib/query/keys";
import { assistStatus, designsLeft, pictureOptions, sharedStatus, type Left } from "./api";

/** Kept right across midnight, and across the same person's other phone. */
const useLeft = <T extends Left>(key: readonly string[], read: () => Promise<T>, on: boolean) =>
  useQuery({
    queryKey: key,
    queryFn: read,
    enabled: on,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: ({ state }) => {
      if (!state.data) return false;
      const untilReset = Date.parse(state.data.resets_at) - Date.now();
      return untilReset > 0 ? untilReset + 1000 : 60_000;
    },
    meta: { handlesError: true },
  });

export const usePictureOptions = (on: boolean) => useLeft(keys.assistPictures, pictureOptions, on);
export const useDesignsLeft = (on: boolean) => useLeft(keys.assistDesigns, designsLeft, on);

/** What help there is, and whether this person has agreed to it. Quiet when it can't be read: everything works without. */
export const useAssist = () =>
  useQuery({
    queryKey: keys.assist,
    queryFn: assistStatus,
    staleTime: 5 * 60_000,
    meta: { handlesError: true },
  });

/** Who has agreed to the help that reads what you've both written. Not held for long: the other's yes can come at any time. */
export const useSharedAssist = (enabled = true) =>
  useQuery({
    queryKey: keys.assistShared,
    queryFn: sharedStatus,
    enabled,
    refetchOnMount: "always",
    meta: { handlesError: true },
  });

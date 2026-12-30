"use client";

import { useQuery } from "@tanstack/react-query";

import { keys } from "@/lib/query/keys";
import { useWrite } from "@/lib/query/mutations";
import { birthdayApi as api } from "./api";
import { nextRefetchIn } from "./derive";
import { birthdayWrites as w } from "./writes";

/** Both birthdays, mine and my partner's; either side is null when it isn't saved. */
export const useBirthday = () => useQuery({ queryKey: keys.birthday, queryFn: api.get });

export const useWriteBirthdayLetter = () => useWrite(w.writeLetter);
export const useBirthdayCheer = () => useWrite(w.cheer);

/**
 * The birthday week. It changes by the clock as well as by writes, so it
 * asks again by itself just after the next seal it knows of breaks, besides
 * the usual refetch on returning to the app.
 */
export const useBirthdaySurprises = () =>
  useQuery({
    queryKey: keys.birthdaySurprises,
    queryFn: api.surprises,
    refetchInterval: (q) => nextRefetchIn(q.state.data, Date.now()),
  });

/** Birthdays gone by, to open again. */
export const useKeptBirthdays = (enabled = true) =>
  useQuery({ queryKey: keys.birthdaysKept, queryFn: api.kept, enabled });

export const useAddSurprise = () => useWrite(w.addSurprise);
export const useChangeSurprise = () => useWrite(w.changeSurprise);
export const useRemoveSurprise = () => useWrite(w.removeSurprise);
export const useOpenSurprise = () => useWrite(w.openSurprise);
export const useAddBirthdayPhoto = () => useWrite(w.addPhoto);
export const useRemoveBirthdayPhoto = () => useWrite(w.removePhoto);
export const useCaptionBirthdayPhoto = () => useWrite(w.captionPhoto);
export const useCloseBirthdayPhoto = () => useWrite(w.closePhoto);
export const useMakeWish = () => useWrite(w.makeWish);

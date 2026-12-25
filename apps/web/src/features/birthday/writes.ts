import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { birthdayApi as api } from "./api";

export const birthdayWrites = {
  // Like a nudge: only meaningful now, so never queued for later.
  cheer: defineWrite({
    mutationKey: ["birthday", "cheer"],
    mutationFn: () => api.cheer(),
    invalidates: [],
    onlineOnly: true,
    // The screen says in place whether it reached them, refusals included.
    handlesError: true,
  }),
  writeLetter: defineWrite({
    mutationKey: ["birthday", "letter"],
    mutationFn: (text: string) => api.writeLetter(text),
    invalidates: [keys.birthday],
    idempotent: "the letter is replaced whole; the same text kept twice is the same letter.",
  }),
};

import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { newYearApi as api } from "./api";

export const newYearWrites = {
  writeLetter: defineWrite({
    mutationKey: ["new-year", "letter"],
    mutationFn: (text: string) => api.writeLetter(text),
    invalidates: [keys.newYear],
    idempotent: "the letter is replaced whole; the same text kept twice is the same letter.",
  }),
};

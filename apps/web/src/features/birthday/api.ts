import { http } from "@/lib/api/http";
import type { BirthdayLetter, Birthdays } from "@/lib/api/types";

export const birthdayApi = {
  get: () => http.get<Birthdays>("/birthday").then((r) => r.data),
  /** Writes this person's letter for the partner's next birthday, or replaces it. */
  writeLetter: (text: string) =>
    http.put<BirthdayLetter>("/birthday/letter", { text }).then((r) => r.data),
  /** A birthday cheer: a nudge that says "Happy birthday.", from the same allowance. */
  cheer: () => http.post<{ left: number }>("/nudge", { style: "birthday" }).then((r) => r.data),
};

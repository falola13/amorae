import { http } from "@/lib/api/http";
import type { AnniversaryLetter, NewYear } from "@/lib/api/types";

export const newYearApi = {
  get: () => http.get<NewYear>("/new-year").then((r) => r.data),
  /** Writes this person's letter for the new year, or replaces it. */
  writeLetter: (text: string) =>
    http.put<AnniversaryLetter>("/new-year/letter", { text }).then((r) => r.data),
};

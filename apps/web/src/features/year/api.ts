import { apiPath, http } from "@/lib/api/http";
import type { YearBook, YearSummary } from "@/lib/api/types";

export const yearApi = {
  /** Which years have a book, newest first. Costs the server nothing to answer. */
  years: () => http.get<YearSummary[]>("/yearbook").then((r) => r.data),
  /** One year's book. The first opening of a day may take a few seconds. */
  book: (year: number) => http.get<YearBook>(apiPath`/yearbook/${year}`).then((r) => r.data),
};

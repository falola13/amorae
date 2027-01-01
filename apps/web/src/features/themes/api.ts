import { apiPath, http } from "@/lib/api/http";
import type { Theme, ThemeEntry, ThemeEntryInput, ThemeLine, ThemeSummary } from "@/lib/api/types";

const withKey = (key?: string) => (key ? { headers: { "Idempotency-Key": key } } : undefined);

export const themesApi = {
  /** Every theme the couple's calendar has reached, newest first. */
  list: () => http.get<ThemeSummary[]>("/themes").then((r) => r.data),
  get: (year: number) => http.get<Theme>(apiPath`/themes/${year}`).then((r) => r.data),
  addLine: (year: number, kind: ThemeLine["kind"], text: string, key?: string) =>
    http
      .post<ThemeLine>(apiPath`/themes/${year}/lines`, { kind, text }, withKey(key))
      .then((r) => r.data),
  updateLine: (id: string, text: string) =>
    http.put<ThemeLine>(apiPath`/themes/lines/${id}`, { text }).then((r) => r.data),
  deleteLine: (id: string) => http.delete(apiPath`/themes/lines/${id}`).then(() => undefined),
  addEntry: (year: number, entry: ThemeEntryInput, key?: string) =>
    http
      .post<ThemeEntry>(apiPath`/themes/${year}/entries`, entry, withKey(key))
      .then((r) => r.data),
  updateEntry: (id: string, text: string, isPrivate: boolean) =>
    http
      .put<ThemeEntry>(apiPath`/themes/entries/${id}`, { text, private: isPrivate })
      .then((r) => r.data),
  deleteEntry: (id: string) => http.delete(apiPath`/themes/entries/${id}`).then(() => undefined),
};

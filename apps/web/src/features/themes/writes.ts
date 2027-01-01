import type { ThemeEntryInput, ThemeLine } from "@/lib/api/types";
import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { themesApi as api } from "./api";

const KEYED =
  "the API keeps the reply against the key, so a second send replays the first answer instead of creating a second row.";
const GONE = "deleting something already gone leaves the same nothing behind.";

// keys.themes is the prefix of every year's, so the list and the page refresh together.
export const themeWrites = {
  addLine: defineWrite({
    mutationKey: ["themes", "line", "add"],
    mutationFn: (a: {
      year: number;
      kind: ThemeLine["kind"];
      text: string;
      idempotencyKey?: string;
    }) => api.addLine(a.year, a.kind, a.text, a.idempotencyKey),
    invalidates: [keys.themes],
    keyed: KEYED,
  }),
  updateLine: defineWrite({
    mutationKey: ["themes", "line", "update"],
    mutationFn: ({ id, text }: { id: string; text: string }) => api.updateLine(id, text),
    invalidates: [keys.themes],
    idempotent: "the same words set twice are the same line.",
  }),
  deleteLine: defineWrite({
    mutationKey: ["themes", "line", "delete"],
    mutationFn: (id: string) => api.deleteLine(id),
    invalidates: [keys.themes],
    idempotent: GONE,
  }),
  addEntry: defineWrite({
    mutationKey: ["themes", "entry", "add"],
    mutationFn: (a: { year: number; entry: ThemeEntryInput; idempotencyKey?: string }) =>
      api.addEntry(a.year, a.entry, a.idempotencyKey),
    invalidates: [keys.themes],
    keyed: KEYED,
  }),
  updateEntry: defineWrite({
    mutationKey: ["themes", "entry", "update"],
    mutationFn: (a: { id: string; text: string; isPrivate: boolean }) =>
      api.updateEntry(a.id, a.text, a.isPrivate),
    invalidates: [keys.themes],
    idempotent: "the same words, shared with the same people, are the same entry.",
  }),
  deleteEntry: defineWrite({
    mutationKey: ["themes", "entry", "delete"],
    mutationFn: (id: string) => api.deleteEntry(id),
    invalidates: [keys.themes],
    idempotent: GONE,
  }),
};

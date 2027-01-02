import { z } from "zod";

import { time12, weekdayDate } from "@/lib/dates";
import { isoDate } from "../blocks/content";
import { template, type Template } from "../registry";
import { themeSchema, type Theme } from "../schemas";

// A flyer is only ever on the phone that made it, until they share the image.

const words = (most: number) => z.string().max(most);
export const LONGEST = { title: 40, line: 32, place: 90, reply: 80 };

export const flyerSchema = z.object({
  theme: themeSchema,
  title: words(LONGEST.title),
  line: words(LONGEST.line),
  date: isoDate.or(z.literal("")),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^$/),
  place: words(LONGEST.place),
  reply: words(LONGEST.reply),
});
export type Flyer = z.infer<typeof flyerSchema>;

export const themeFrom = (t: Template): Theme => ({ ...(t.theme as Theme), appearance: undefined });

export const blankFlyer = (): Flyer => ({
  theme: themeFrom(template("atelier-party")!),
  title: "",
  line: "",
  date: "",
  time: "",
  place: "",
  reply: "",
});

/** What was kept, or a new one when there is none or it can no longer be read. */
export const flyerFrom = (kept: unknown): Flyer => flyerSchema.safeParse(kept).data ?? blankFlyer();

/** The lines under the cover, as they will be read. */
export const detailsOf = (f: Flyer) => ({
  kind: "details" as const,
  day: f.date && weekdayDate(f.date),
  time: time12(f.time),
  place: f.place.trim(),
  reply: f.reply.trim(),
});

/** What it can't go out without, in words to show, or nothing. */
export function missingFrom(f: Flyer): string | null {
  const gone = [
    !f.title.trim() && "a headline",
    !f.date && "the day",
    !f.place.trim() && "the place",
  ].filter((x) => x !== false);
  if (gone.length === 0) return null;
  const list = gone.length > 1 ? `${gone.slice(0, -1).join(", ")} and ${gone.at(-1)}` : gone[0];
  return `Add ${list} first, so people know where to be.`;
}

export const HEADLINES = [
  "Birthday\ndinner",
  "You’re\ninvited",
  "Save\nthe date",
  "Dinner\nat ours",
];

/** A plain name for the file they keep. */
export const fileName = (f: Flyer) =>
  `${
    f.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "flyer"
  }.jpg`;

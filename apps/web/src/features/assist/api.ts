import { z } from "zod";

import { HEADING_FONTS } from "@/features/studio/registry";
import { cardSchema, colorsSchema } from "@/features/studio/schemas";
import { http } from "@/lib/api/http";
import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";

// Help with a surprise or a plan. Everything here is a suggestion: nothing is
// saved by the API, and nothing is used until the person says so.

const statusSchema = z.object({
  on: z.boolean(),
  words: z.boolean(),
  pictures: z.boolean(),
  agreed: z.boolean(),
  notice: z.string(),
  sent_to: z.array(z.string()),
});
export type AssistStatus = z.infer<typeof statusSchema>;

const sharedSchema = z.object({
  on: z.boolean(),
  mine: z.boolean(),
  partner: z.boolean(),
  notice: z.string(),
  sent_to: z.array(z.string()),
});

const ideaSchema = z.object({
  kind: z.enum(["surprise", "plan"]),
  title: z.string(),
  occasion: z.string(),
  run: z.string(),
  style: z.string(),
  date: z.string(),
  start_time: z.string(),
  location: z.string(),
});
/** A form filled in from a line. Empty fields are for the person to decide. */
export type Idea = z.infer<typeof ideaSchema>;

export type WordsAsk = {
  kind: "letter" | "note" | "prayer";
  tone: "warm" | "playful" | "tender";
  notes: string;
};
export type PictureAsk = { style: string; scene: string };

const designsSchema = z.object({
  designs: z
    .array(
      z.object({
        name: z.string(),
        card: cardSchema,
        font: z.enum(HEADING_FONTS),
        colors: colorsSchema,
        title: z.string(),
        picture: z.object({ style: z.string(), scene: z.string() }),
      }),
    )
    .min(1),
  remaining: z.number().int().nonnegative(),
});
/** One card designed from a few words, and a picture that would suit it. */
export type CardDesign = z.infer<typeof designsSchema>["designs"][number];
export type DesignChange = "more" | "colour" | "calm" | "bigger" | "playful" | "grown-up";
export type DesignAsk = {
  occasion: string;
  notes: string;
  change?: DesignChange;
  from?: Pick<CardDesign, "card" | "font" | "colors">;
};

const leftSchema = z.object({
  remaining: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  resets_at: z.iso.datetime({ offset: true }),
});
/** How many more times something can be asked for today. */
export type Left = z.infer<typeof leftSchema>;

const optionsSchema = leftSchema.extend({
  styles: z
    .array(
      z.object({
        id: z.string(),
        group: z.string(),
        label: z.string(),
        hint: z.string(),
      }),
    )
    .min(1),
});

export const pictureOptions = () =>
  http.get("/assist/pictures").then((r) => optionsSchema.parse(r.data));

export const designsLeft = () => http.get("/assist/designs").then((r) => leftSchema.parse(r.data));

// A draft or a picture takes longer than anything else the app asks for. Just
// over what the API and the proxy allow, so that theirs is the answer shown.
const SLOW = { timeout: 32_000 };

const api = {
  status: () => http.get("/assist").then((r) => statusSchema.parse(r.data)),
  agree: (notice: string) =>
    http.put("/assist/consent", { notice }).then((r) => statusSchema.parse(r.data)),
  withdraw: () => http.delete("/assist/consent").then((r) => statusSchema.parse(r.data)),
  shared: () => http.get("/assist/shared").then((r) => sharedSchema.parse(r.data)),
  agreeShared: (notice: string) =>
    http.put("/assist/shared", { notice }).then((r) => sharedSchema.parse(r.data)),
  withdrawShared: () => http.delete("/assist/shared").then((r) => sharedSchema.parse(r.data)),
  suggest: (text: string) =>
    http.post("/assist", { text }, SLOW).then((r) => ideaSchema.parse(r.data)),
  words: (a: WordsAsk) =>
    http.post("/assist/words", a, SLOW).then((r) => z.object({ text: z.string() }).parse(r.data)),
  design: (a: DesignAsk) =>
    http.post("/assist/designs", a, SLOW).then((r) => designsSchema.parse(r.data)),
  picture: (a: PictureAsk) =>
    http
      .post("/assist/pictures", a, SLOW)
      .then((r) =>
        z
          .object({ mime: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.base64() })
          .parse(r.data),
      ),
};
export const assistStatus = api.status;
export const sharedStatus = api.shared;

// Sent now or not at all: a saved line would keep a surprise on a phone that
// two people share.
const now = { onlineOnly: true, handlesError: true } as const;

export const assistWrites = {
  agree: defineWrite({
    mutationKey: ["assist", "agree"],
    mutationFn: api.agree,
    invalidates: [keys.assist],
    ...now,
  }),
  withdraw: defineWrite({
    mutationKey: ["assist", "withdraw"],
    mutationFn: () => api.withdraw(),
    invalidates: [keys.assist],
    ...now,
  }),
  // Today's question says whether its guesses can be read, so it is asked again.
  agreeShared: defineWrite({
    mutationKey: ["assist", "agree-shared"],
    mutationFn: api.agreeShared,
    invalidates: [keys.assistShared, keys.questionToday],
    ...now,
  }),
  withdrawShared: defineWrite({
    mutationKey: ["assist", "withdraw-shared"],
    mutationFn: () => api.withdrawShared(),
    invalidates: [keys.assistShared, keys.questionToday],
    ...now,
  }),
  suggest: defineWrite({
    mutationKey: ["assist", "suggest"],
    mutationFn: api.suggest,
    invalidates: [],
    ...now,
  }),
  words: defineWrite({
    mutationKey: ["assist", "words"],
    mutationFn: api.words,
    invalidates: [],
    ...now,
  }),
  design: defineWrite({
    mutationKey: ["assist", "design"],
    mutationFn: api.design,
    invalidates: [keys.assistDesigns],
    ...now,
  }),
  picture: defineWrite({
    mutationKey: ["assist", "picture"],
    mutationFn: api.picture,
    invalidates: [keys.assistPictures],
    ...now,
  }),
};

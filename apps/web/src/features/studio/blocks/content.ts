import { z } from "zod";

import { limits } from "../registry";

// What each kind of block holds: its shape, its empty form, and which
// photographs it shows. Everything that isn't React, so nothing outside this
// file (and the kind's own view) needs to know one kind from another.

/** Counted as the API counts: an emoji is one character, not two. */
const text = (most: number) => z.string().refine((s) => [...s].length <= most, "Too long");
const unit = z.number().min(0).max(1);
export const isoDate = z.iso.date();

export const photoSchema = z.strictObject({
  asset_id: z.uuid(),
  caption: text(limits.caption).optional(),
  alt: text(limits.caption),
  focal: z.strictObject({ x: unit, y: unit }).optional(),
  fit: z.enum(["cover", "contain"]).optional(),
  crop: z
    .strictObject({ x: unit, y: unit, width: unit.positive(), height: unit.positive() })
    .refine((c) => c.x + c.width <= 1 + 1e-6 && c.y + c.height <= 1 + 1e-6, "Outside the photo")
    .optional(),
});
export type PhotoRef = z.infer<typeof photoSchema>;

const sealed = z.strictObject({ label: text(limits.title), message: text(limits.letter) });

const props = {
  hero: z.strictObject({
    title: text(limits.title),
    subtitle: text(limits.caption).optional(),
    photo: photoSchema.optional(),
  }),
  letter: z.strictObject({
    heading: text(limits.title).optional(),
    paragraphs: z
      .array(z.string())
      .refine((p) => p.reduce((n, s) => n + [...s].length, 0) <= limits.letter, "Too long"),
  }),
  gallery: z.strictObject({ photos: z.array(photoSchema).max(limits.gallery_images) }),
  countdown: z.strictObject({ label: text(limits.title) }),
  memory: z.strictObject({
    title: text(limits.title),
    body: text(limits.letter),
    photo: photoSchema.optional(),
  }),
  reasons: z.strictObject({ items: z.array(text(limits.reason)).max(limits.reasons) }),
  scripture: z.strictObject({
    reference: text(limits.title),
    verse: text(limits.letter).optional(),
    prayer: text(limits.letter).optional(),
  }),
  timeline: z.strictObject({
    items: z
      .array(
        z.strictObject({
          date: isoDate,
          title: text(limits.title),
          body: text(limits.reason),
          photo: photoSchema.optional(),
        }),
      )
      .max(limits.timeline_items),
  }),
  envelope: sealed,
  gift: sealed,
  final: z.strictObject({ message: text(limits.letter), photo: photoSchema.optional() }),
  quiz: z.strictObject({
    questions: z
      .array(
        z.strictObject({
          question: text(limits.caption),
          choices: z.array(text(limits.title)).max(limits.quiz_choices),
          answer_index: z.number().int().min(0),
        }),
      )
      .max(limits.quiz_questions),
  }),
  scratch: sealed,
};

export type Kind = keyof typeof props;
export type PropsOf<K extends Kind> = z.infer<(typeof props)[K]>;

export type Content<K extends Kind> = {
  kind: K;
  version: number;
  props: (typeof props)[K];
  blank: () => PropsOf<K>;
  photos: (p: PropsOf<K>) => PhotoRef[];
  /** The same content with each photograph changed, or taken out when `f` gives null. */
  withPhotos: (p: PropsOf<K>, f: (photo: PhotoRef) => PhotoRef | null) => PropsOf<K>;
  /** Every word in it, in reading order: the plain version, and the outline's line. */
  words: (p: PropsOf<K>) => string[];
};

const noPhotos = { photos: () => [], withPhotos: <P>(p: P) => p };

type OnePhoto = { photo?: PhotoRef };
/** For a block with at most one photograph. */
const onePhoto = {
  photos: (p: OnePhoto) => (p.photo ? [p.photo] : []),
  withPhotos: <P extends OnePhoto>(p: P, f: (photo: PhotoRef) => PhotoRef | null): P =>
    p.photo ? { ...p, photo: f(p.photo) ?? undefined } : p,
};

const define = <K extends Kind>(c: Omit<Content<K>, "version" | "props">): Content<K> => ({
  version: 1,
  props: props[c.kind],
  ...c,
});

const sealedContent = {
  blank: () => ({ label: "", message: "" }),
  ...noPhotos,
  words: (p: { label: string; message: string }) => [p.label, p.message],
};

/** The one place a kind of block is added on this side. */
export const contents: { [K in Kind]: Content<K> } = {
  hero: define({
    kind: "hero",
    blank: () => ({ title: "" }),
    ...onePhoto,
    words: (p) => [p.title, p.subtitle ?? ""],
  }),
  letter: define({
    kind: "letter",
    blank: () => ({ paragraphs: [""] }),
    ...noPhotos,
    words: (p) => [p.heading ?? "", ...p.paragraphs],
  }),
  gallery: define({
    kind: "gallery",
    blank: () => ({ photos: [] }),
    photos: (p) => p.photos,
    withPhotos: (p, f) => ({ photos: p.photos.flatMap((x) => f(x) ?? []) }),
    words: (p) => p.photos.map((x) => x.caption ?? ""),
  }),
  countdown: define({
    kind: "countdown",
    blank: () => ({ label: "" }),
    ...noPhotos,
    words: (p) => [p.label],
  }),
  memory: define({
    kind: "memory",
    blank: () => ({ title: "", body: "" }),
    ...onePhoto,
    words: (p) => [p.title, p.body],
  }),
  reasons: define({
    kind: "reasons",
    blank: () => ({ items: [""] }),
    ...noPhotos,
    words: (p) => p.items,
  }),
  scripture: define({
    kind: "scripture",
    blank: () => ({ reference: "" }),
    ...noPhotos,
    words: (p) => [p.reference, p.verse ?? "", p.prayer ?? ""],
  }),
  timeline: define({
    kind: "timeline",
    blank: () => ({ items: [] }),
    photos: (p) => p.items.flatMap((i) => i.photo ?? []),
    withPhotos: (p, f) => ({
      items: p.items.map((i) => (i.photo ? { ...i, photo: f(i.photo) ?? undefined } : i)),
    }),
    words: (p) => p.items.flatMap((i) => [i.title, i.body]),
  }),
  envelope: define({ kind: "envelope", ...sealedContent }),
  gift: define({ kind: "gift", ...sealedContent }),
  final: define({
    kind: "final",
    blank: () => ({ message: "" }),
    ...onePhoto,
    words: (p) => [p.message],
  }),
  quiz: define({
    kind: "quiz",
    blank: () => ({ questions: [] }),
    ...noPhotos,
    words: (p) => p.questions.map((q) => q.question),
  }),
  scratch: define({ kind: "scratch", ...sealedContent }),
};

export const isKind = (kind: string): kind is Kind => Object.hasOwn(contents, kind);

// A kind and its own props always travel together in a Block, which TypeScript
// cannot follow through a lookup; the cast is made once, here.
type Loose = { kind: Kind; props: unknown };
const of = (kind: Kind) => contents[kind] as unknown as Content<"gallery">;

export const photosOf = (b: Loose): PhotoRef[] => of(b.kind).photos(b.props as never);
export const wordsOf = (b: Loose): string[] =>
  of(b.kind)
    .words(b.props as never)
    .filter((w) => w.trim() !== "");
export const swapPhotos = <B extends Loose>(b: B, f: (p: PhotoRef) => PhotoRef | null): B => ({
  ...b,
  props: of(b.kind).withPhotos(b.props as never, f),
});
/** Nobody has put anything in it yet. */
export const isBlank = (b: Loose) => photosOf(b).length === 0 && wordsOf(b).length === 0;

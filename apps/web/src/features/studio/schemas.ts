import { z } from "zod";

import { contents, isKind, isoDate, type Kind, type PropsOf } from "./blocks/content";
import {
  ALIGNS,
  BODY_FONTS,
  blockEntry,
  CARD,
  DECORATIONS,
  FRAMES,
  HEADING_FONTS,
  INTENSITIES,
  LAYOUTS,
  limits,
  MOTIONS,
  OPENINGS,
  REACTIONS,
  SCALES,
  SCHEMA_VERSION,
  SPACINGS,
  TEMPLATE_IDS,
  WIDTHS,
} from "./registry";

// Everything Studio reads off the wire is parsed here. A design this copy of
// the app doesn't understand is refused (UnsupportedDesign) rather than opened
// and saved back without the part it couldn't read.

const id = z.uuid();
const instant = z.iso.datetime({ offset: true });
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const ms = z.number().int().min(0).max(limits.motion_ms);
const offset = z.number().int().min(-840).max(840);

export const colorsSchema = z.strictObject({ paper: hex, ink: hex, muted: hex, accent: hex });

const controls = {
  colors: colorsSchema.optional(),
  scale: z.enum(SCALES).optional(),
  spacing: z.enum(SPACINGS).optional(),
  width: z.enum(WIDTHS).optional(),
  align: z.enum(ALIGNS).optional(),
  frame: z.enum(FRAMES).optional(),
  decoration_id: z.enum(DECORATIONS).optional(),
  delay_ms: ms.optional(),
  duration_ms: ms.optional(),
};
export const appearanceSchema = z.strictObject({
  ...controls,
  palette_id: z.string().optional(),
  heading_font: z.enum(HEADING_FONTS).optional(),
  body_font: z.enum(BODY_FONTS).optional(),
  motion: z.enum(MOTIONS).optional(),
});
export type Appearance = z.infer<typeof appearanceSchema>;

export const cardSchema = z.strictObject({
  layout: z.enum(CARD.layout),
  pattern: z.enum(CARD.pattern),
  strength: z.enum(CARD.strength),
  case: z.enum(CARD.case),
  size: z.enum(CARD.size),
  tilt: z.enum(CARD.tilt),
  edge: z.enum(CARD.edge),
});
/** How a made card is arranged. Its colours and lettering are the theme's own. */
export type Card = z.infer<typeof cardSchema>;

export const themeSchema = z.strictObject({
  appearance: z.strictObject(controls).optional(),
  template_id: z.enum(TEMPLATE_IDS),
  template_version: z.number().int().positive(),
  palette_id: z.string(),
  heading_font: z.enum(HEADING_FONTS),
  body_font: z.enum(BODY_FONTS),
  motion: z.enum(MOTIONS),
  intensity: z.enum(INTENSITIES),
  quiet: z.boolean().optional(),
  opening: z.enum(OPENINGS).optional(),
  design: cardSchema.optional(),
});
export type Theme = z.infer<typeof themeSchema>;

export type BlockOf<K extends Kind> = {
  id: string;
  kind: K;
  version: number;
  variant: string;
  appearance?: Appearance;
  props: PropsOf<K>;
};
export type Block = { [K in Kind]: BlockOf<K> }[Kind];

const blockShape = z.strictObject({
  id,
  kind: z.string(),
  version: z.number().int().positive().default(1),
  variant: z.string(),
  appearance: appearanceSchema.optional(),
  props: z.unknown(),
});

/** A kind, a version or a layout that is newer than this copy of the app. */
const isUnknown = (b: { kind: string; version: number; variant: string }) =>
  !isKind(b.kind) || !blockEntry(b.kind, b.version)?.variants.includes(b.variant);

export const blockSchema = blockShape.transform((b, ctx): Block => {
  if (isUnknown(b)) {
    ctx.addIssue({ code: "custom", message: "unsupported", path: ["version"] });
    return z.NEVER;
  }
  const parsed = contents[b.kind as Kind].props.safeParse(b.props);
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "That block isn’t shaped as its kind should be." });
    return z.NEVER;
  }
  return { ...b, props: parsed.data } as Block;
});

export const sceneSchema = z.strictObject({
  id,
  block_ids: z.array(id),
  layout: z.enum(LAYOUTS),
  appearance: appearanceSchema.optional(),
  advance: z.enum(["manual", "timed"]),
  dwell_ms: z.number().int().min(limits.dwell_min_ms).max(limits.dwell_max_ms).optional(),
});
export type Scene = z.infer<typeof sceneSchema>;

export const releaseSchema = z.strictObject({
  id,
  label: z.string(),
  local_date: isoDate,
  local_time: clock,
  utc_offset_minutes: offset.optional(),
  block_ids: z.array(id),
  notify: z.boolean(),
  scenes: z.array(sceneSchema).optional(),
  appearance: appearanceSchema.optional(),
});
export type Release = z.infer<typeof releaseSchema>;

export const documentSchema = z
  .strictObject({
    schema_version: z.literal(SCHEMA_VERSION),
    title: z.string(),
    occasion: z.string().min(1),
    occasion_label: z.string().optional(),
    event_date: isoDate,
    final_utc_offset_minutes: offset.optional(),
    timezone: z.string().min(1),
    countdown_days: z.number().int().min(0).max(limits.countdown_days),
    final_local_time: clock,
    discovery: z.strictObject({
      mode: z.enum(["first_release", "countdown"]),
      teaser_title: z.string().optional(),
    }),
    theme: themeSchema,
    blocks: z.array(blockSchema).max(limits.blocks),
    releases: z.array(releaseSchema).max(limits.releases),
  })
  .superRefine((d, ctx) => {
    const bad = (message: string) => ctx.addIssue({ code: "custom", message });
    const ids = [
      ...d.blocks.map((b) => b.id),
      ...d.releases.flatMap((r) => [r.id, ...(r.scenes ?? []).map((s) => s.id)]),
    ];
    if (new Set(ids).size !== ids.length) bad("Two parts share an ID.");
    const known = new Set(d.blocks.map((b) => b.id));
    const placed = d.releases.flatMap((r) => r.block_ids);
    if (placed.some((b) => !known.has(b))) bad("A chapter mentions something that isn’t here.");
    if (new Set(placed).size !== placed.length) bad("The same block is in two places.");
    for (const r of d.releases) {
      if (!r.scenes?.length) continue;
      if (r.scenes.flatMap((s) => s.block_ids).join() !== r.block_ids.join())
        bad("The scenes don’t match their chapter.");
    }
  });
export type StudioDocument = z.infer<typeof documentSchema>;

/** A design made with a newer Studio than this page is running. */
export class UnsupportedDesign extends Error {
  constructor() {
    super("This was made with a newer Studio. Refresh Amorae to open it.");
    this.name = "UnsupportedDesign";
  }
}

const isVersionIssue = (i: z.core.$ZodIssue) =>
  i.message === "unsupported" || i.path.at(-1) === "schema_version";

/** Parses, telling "newer than me" apart from "broken". */
export function parseWith<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  if (parsed.error.issues.some(isVersionIssue)) throw new UnsupportedDesign();
  throw parsed.error;
}

// --- the creator's ---

export const plannedSchema = z.object({
  release_id: id,
  opens_at: instant,
  local_date: isoDate,
  local_time: clock,
  utc_offset_minutes: z.number(),
  blocks: z.number(),
});
export type Planned = z.infer<typeof plannedSchema>;

const stateSchema = z.enum(["draft", "published", "cancelled", "archived"]);

export const summarySchema = z.object({
  id,
  title: z.string(),
  occasion: z.string(),
  occasion_label: z.string().optional(),
  event_date: isoDate,
  template_id: z.string(),
  state: stateSchema,
  revision: z.number(),
  published_revision: z.number().nullable(),
  /** Saved here, and not yet in what is scheduled. */
  unpublished_changes: z.boolean(),
  discovery_at: instant.optional(),
  final_at: instant.optional(),
  updated_at: instant,
});
export type Summary = z.infer<typeof summarySchema>;

export const anchorSchema = z.object({
  date: isoDate,
  start_time: z.string().optional(),
  timezone: z.string(),
});
export type Anchor = z.infer<typeof anchorSchema>;

export const draftSchema = z.object({
  id,
  recipient_id: id,
  revision: z.number(),
  document: documentSchema,
  state: stateSchema,
  updated_at: instant,
  published_revision: z.number().nullable(),
  /** Saved here, and not yet in what is scheduled. */
  unpublished_changes: z.boolean(),
  source: z
    .object({
      event_id: id.nullable(),
      last_reviewed: anchorSchema,
      status: z.enum(["current", "changed", "removed", "unavailable"]),
      current_anchor: anchorSchema.optional(),
    })
    .optional(),
  opened: z.object({
    releases: z
      .array(releaseSchema)
      .nullable()
      .transform((r) => r ?? []),
    blocks: z
      .array(blockSchema)
      .nullable()
      .transform((b) => b ?? []),
  }),
  discovered: z.boolean(),
  published_schedule: z.array(plannedSchema),
  discovery_at: instant.optional(),
  final_at: instant.optional(),
  reactions: z.record(z.string(), z.enum(REACTIONS)),
  server_now: instant,
});
export type Draft = z.infer<typeof draftSchema>;

const issueSchema = z.object({
  code: z.string(),
  message: z.string(),
  field: z.string(),
  block_id: id.optional(),
  release_id: id.optional(),
});
export type Issue = z.infer<typeof issueSchema>;

export const reviewSchema = z.object({
  errors: z.array(issueSchema),
  warnings: z.array(issueSchema),
  normalized_schedule: z.array(plannedSchema),
  discovery_at: instant.nullable(),
  final_at: instant.nullable(),
});
export type Review = z.infer<typeof reviewSchema>;

export const versionSchema = z.object({
  id,
  revision: z.number(),
  kind: z.enum(["manual", "published"]),
  title: z.string(),
  created_at: instant,
});
export type Version = z.infer<typeof versionSchema>;

export const assetSchema = z.object({
  id,
  state: z.enum(["pending", "ready", "deleting", "failed"]),
  url: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  byte_count: z.number(),
});
export type Asset = z.infer<typeof assetSchema>;

const patternSchema = z.strictObject({
  layout: z.enum(LAYOUTS),
  appearance: appearanceSchema.optional(),
  advance: z.enum(["manual", "timed"]),
  dwell_ms: z.number().int().optional(),
  slots: z.array(
    z.strictObject({
      kind: z.string(),
      version: z.number().int().positive(),
      variant: z.string(),
      appearance: appearanceSchema.optional(),
    }),
  ),
});
export type Pattern = z.infer<typeof patternSchema>;

export const designSchema = z.strictObject({
  kind: z.enum(["style", "scene", "starter"]),
  theme: themeSchema,
  patterns: z.array(patternSchema),
});
export type Design = z.infer<typeof designSchema>;

export const designSummarySchema = z.object({
  id,
  name: z.string(),
  revision: z.number(),
  kind: z.enum(["style", "scene", "starter"]),
  updated_at: instant,
});
export type DesignSummary = z.infer<typeof designSummarySchema>;
export const savedDesignSchema = z.object({
  id,
  name: z.string(),
  revision: z.number(),
  design: designSchema,
});
export type SavedDesign = z.infer<typeof savedDesignSchema>;

// --- the recipient's. No field here could hold anything that hasn't opened. ---

const countdownSchema = z.object({ event_date: isoDate, timezone: z.string(), ends_at: instant });
export type Countdown = z.infer<typeof countdownSchema>;
const stageSchema = z.enum(["countdown", "active", "final", "archived"]);
export type Stage = z.infer<typeof stageSchema>;

/** A block this copy of the app can't draw. Its place is kept, and says so. */
export type Unreadable = { id: string; kind: "unreadable" };
export type ReaderBlock = Block | Unreadable;

const readerBlockSchema = z
  .looseObject({ id })
  .transform(
    (raw): ReaderBlock => blockSchema.safeParse(raw).data ?? { id: raw.id, kind: "unreadable" },
  );

export const readerAssetSchema = z.object({
  id,
  kind: z.string(),
  url: z.string().startsWith("/api/v1/studio/media/"),
  width: z.number(),
  height: z.number(),
});
export type ReaderAsset = z.infer<typeof readerAssetSchema>;

export const chapterSchema = z.object({
  id,
  opens_at: instant,
  label: z.string(),
  theme: themeSchema.extend({ template_id: z.string().min(1) }),
  presentation_version: z.number().default(1),
  scenes: z.array(sceneSchema),
  blocks: z.array(readerBlockSchema),
  assets: z.array(readerAssetSchema),
  opened: z.boolean(),
  reaction: z.enum(REACTIONS).optional(),
});
export type Chapter = z.infer<typeof chapterSchema>;

export const readerSchema = z.object({
  id,
  server_now: instant,
  stage: stageSchema,
  teaser_title: z.string().optional(),
  countdown: countdownSchema.optional(),
  chapters: z.array(chapterSchema),
});
export type Reader = z.infer<typeof readerSchema>;

export const receivedSummarySchema = z.object({
  id,
  stage: stageSchema,
  teaser_title: z.string().optional(),
  countdown: countdownSchema.optional(),
  latest_label: z.string().optional(),
  latest_at: instant.optional(),
  unopened: z.number(),
});
export type ReceivedSummary = z.infer<typeof receivedSummarySchema>;

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().optional() });

import { photosOf } from "./blocks/content";
import { over, lookOf } from "./renderer/look";
import { palette, PRESENTATION_VERSION } from "./registry";
import { planOf } from "./schedule";
import type {
  Appearance,
  Asset,
  Chapter,
  Reader,
  ReaderAsset,
  Release,
  Scene,
  Stage,
  StudioDocument,
  Theme,
} from "./schemas";

// The creator's preview: the same shape the recipient is sent, made from the
// creator's own draft and a pretend clock. Nothing here asks the server for
// anything, so looking at a chapter early can't open it, count it or notify.

/** How long a finished experience stays of the moment (reader.go). */
const FINAL_LASTS = 48 * 3_600_000;

const settle = (a: Appearance | undefined): Appearance | undefined =>
  a?.palette_id && !a.colors ? { ...a, colors: palette(a.palette_id)?.colors } : a;

/** A chapter's theme with its own changes folded in, as publishing settles it. */
function settledTheme(theme: Theme, release: Release): Theme {
  const look = over(lookOf(theme), release.appearance);
  return {
    ...theme,
    palette_id: release.appearance?.palette_id ?? theme.palette_id,
    heading_font: look.heading,
    body_font: look.body,
    motion: look.motion,
    appearance: {
      colors: look.colors,
      scale: look.scale,
      spacing: look.spacing,
      width: look.width,
      align: look.align,
      frame: look.frame,
      decoration_id: look.decoration,
      delay_ms: look.delay,
      duration_ms: look.duration,
    },
  };
}

/** A chapter nobody arranged reads as one ordered stack. */
export const scenesOf = (r: Release): Scene[] =>
  r.scenes?.length
    ? r.scenes.map((s) => ({ ...s, appearance: settle(s.appearance) }))
    : [{ id: r.id, block_ids: r.block_ids, layout: "stack", advance: "manual" }];

export function chapterOf(
  d: StudioDocument,
  release: Release,
  assets: readonly Asset[],
  opensAt = "1970-01-01T00:00:00Z",
): Chapter {
  const byId = new Map(d.blocks.map((b) => [b.id, b]));
  const blocks = release.block_ids.flatMap((id) => {
    const b = byId.get(id);
    return b ? [{ ...b, appearance: settle(b.appearance) }] : [];
  });
  const shown = new Set(blocks.flatMap((b) => photosOf(b).map((p) => p.asset_id)));
  return {
    id: release.id,
    opens_at: opensAt,
    label: release.label,
    theme: settledTheme(d.theme, release),
    presentation_version: PRESENTATION_VERSION,
    scenes: scenesOf(release),
    blocks,
    // Only what this chapter itself shows, as the recipient would be sent.
    assets: assets.flatMap((a): ReaderAsset[] =>
      shown.has(a.id) && a.url
        ? [{ id: a.id, kind: "image", url: a.url, width: a.width ?? 0, height: a.height ?? 0 }]
        : [],
    ),
    opened: false,
  };
}

/** What the recipient would be sent at `now`, or null while they'd see nothing. */
export function previewAt(
  id: string,
  d: StudioDocument,
  assets: readonly Asset[],
  now: number,
): Reader | null {
  const plan = planOf(d);
  if (plan.discoveryAt === null || plan.finalAt === null || now < plan.discoveryAt) return null;
  const due = plan.releases.filter((r) => Date.parse(r.opens_at) <= now);
  const stage: Stage =
    now >= plan.finalAt + FINAL_LASTS
      ? "archived"
      : now >= plan.finalAt
        ? "final"
        : due.length > 0
          ? "active"
          : "countdown";
  const shows = d.discovery.mode === "countdown";
  return {
    id,
    server_now: new Date(now).toISOString(),
    stage,
    teaser_title: shows ? d.discovery.teaser_title || undefined : undefined,
    countdown:
      shows && now < plan.finalAt
        ? {
            event_date: d.event_date,
            timezone: d.timezone,
            ends_at: new Date(plan.finalAt).toISOString(),
          }
        : undefined,
    chapters: due.flatMap((p) => {
      const r = d.releases.find((x) => x.id === p.release_id);
      return r ? [chapterOf(d, r, assets, p.opens_at)] : [];
    }),
  };
}

/**
 * What is undone before a chapter, if anything. Only one that begins with a
 * front page has an outside to open; a note on the way there just opens.
 */
export function openingOf(chapter: Chapter) {
  const name = chapter.theme.opening;
  const first = chapter.scenes[0]?.block_ids[0];
  const front = chapter.blocks.find((b) => b.id === first)?.kind === "hero";
  return name && name !== "none" && front ? name : undefined;
}
/** These two have the front page on them already. */
export const showsCover = (name: string) => name === "card" || name === "print";

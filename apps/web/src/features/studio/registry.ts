import manifest from "./contract/manifest.json";
import catalogue from "./contract/occasions.json";

// What a design may be made of. The lists below are the web's own names for
// the manifest the API validates against; registry.test.ts fails if they part.

export const SCHEMA_VERSION = 1;
/** How a published chapter is drawn. A chapter pins the one it was sent with. */
export const PRESENTATION_VERSION = 1;

export const TEMPLATE_IDS = [
  "editorial",
  "memory-book",
  "cinema",
  "minimalist",
  "botanical",
  "creative",
  "atelier-bloom",
  "atelier-print",
  "atelier-tide",
  "atelier-orbit",
  "atelier-snap",
  "atelier-party",
  "atelier-ribbon",
  "atelier-candle",
  "atelier-made",
] as const;
/** The look drawn from the design kept with it, not one of ours to pick from a list. */
export const MADE = "atelier-made";
export const HEADING_FONTS = [
  "cormorant",
  "newsreader",
  "manrope",
  "caveat",
  "bebas",
  "fraunces",
] as const;
export const BODY_FONTS = ["newsreader", "manrope"] as const;
export const MOTIONS = [
  "none",
  "fade",
  "slide",
  "stagger",
  "page-turn",
  "typewriter",
  "cinematic-zoom",
  "stack",
  "seal",
  "parallax",
] as const;
export const INTENSITIES = ["none", "subtle", "expressive"] as const;
export const SCALES = ["small", "standard", "large"] as const;
export const SPACINGS = ["compact", "regular", "airy"] as const;
export const WIDTHS = ["reading", "wide", "full"] as const;
export const ALIGNS = ["start", "center", "end"] as const;
export const FRAMES = ["none", "print", "film"] as const;
export const DECORATIONS = ["none", "hairline", "mounts", "letterbox", "linen", "blocks"] as const;
export const LAYOUTS = ["stack", "split", "grid", "full-bleed", "sequence"] as const;
/** What they undo before the first page. */
export const OPENINGS = ["none", "card", "letter", "gift", "candle", "print"] as const;
/** What each part of a made card may be. */
export const CARD = {
  layout: ["poster", "split", "window", "band", "label", "corner", "side", "circle"],
  pattern: ["plain", "stripes", "dots", "checks", "rays", "scallops", "grid", "confetti"],
  strength: ["soft", "bold"],
  case: ["as-is", "upper"],
  size: ["calm", "big", "huge"],
  tilt: ["none", "left", "right"],
  edge: ["none", "line", "thick"],
} as const;
export const REACTIONS = ["love", "joy", "tears", "thankful", "wow"] as const;

export type Motion = (typeof MOTIONS)[number];
export type Layout = (typeof LAYOUTS)[number];
export type OpeningName = (typeof OPENINGS)[number];
export type Reaction = (typeof REACTIONS)[number];
export type Colors = { paper: string; ink: string; muted: string; accent: string };

export const limits = manifest.limits;

export const templates = manifest.templates;
export type Template = (typeof templates)[number];
export const palettes = manifest.palettes;
export type Palette = (typeof palettes)[number];

/** A version nobody named is the first one. */
export const template = (id: string, version = 1): Template | undefined =>
  templates.find((t) => t.id === id && t.version === version);

export const palette = (id: string): Palette | undefined => palettes.find((p) => p.id === id);

/** The layout a template gives a kind of block. */
export const variantFor = (templateId: string, kind: string): string | undefined =>
  (template(templateId)?.variants as Record<string, string> | undefined)?.[kind];

export const blockEntry = (kind: string, version = 1) =>
  manifest.blocks.find((b) => b.kind === kind && b.version === version);

/** Words to read: a scene holding one waits for a tap, never a timer. */
export const isReading = (kind: string) => blockEntry(kind)?.reading ?? true;

export type Slot = { day_offset: number; time: string; kinds: string[] };
export type Collection = { id: string; label: string; slots: Slot[] };
export type Occasion = {
  id: string;
  version: number;
  label_key: string;
  label: string;
  suggested_month_day?: string;
  /** Where the date already lives in Amorae, when it does. */
  date_source?: string;
  template_ids: string[];
  suggested_slots: Slot[];
  collections?: Collection[];
};

/** The starters. Any of them can be had at any time of year. */
export const occasions: Occasion[] = catalogue.items;
export const CUSTOM_OCCASION = "custom";

export function occasionLabel(id: string, own?: string): string {
  return own || occasions.find((o) => o.id === id)?.label || "Something of your own";
}

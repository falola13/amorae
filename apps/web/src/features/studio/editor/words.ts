import type { Kind } from "../blocks/content";
import type { Layout } from "../registry";

// The plain names for what the registry calls by ID.

type Named = Record<string, string>;

export const KIND_NAMES: Record<Kind, { name: string; about: string }> = {
  hero: { name: "Opening", about: "A title, and a photo if you like" },
  letter: { name: "Letter", about: "As long or as short as you want" },
  gallery: { name: "Photos", about: "One, or a whole set" },
  memory: { name: "Memory", about: "Something that happened, in your words" },
  reasons: { name: "Reasons", about: "A list, read one at a time or together" },
  scripture: { name: "Scripture or prayer", about: "A reference, a verse, a prayer" },
  timeline: { name: "Timeline", about: "Dates that mattered, in order" },
  countdown: { name: "Countdown", about: "To the final moment" },
  envelope: { name: "Sealed note", about: "They break the seal to read it" },
  gift: { name: "Wrapped surprise", about: "They unwrap it" },
  quiz: { name: "Quiz", about: "Questions only the two of you know" },
  scratch: { name: "Scratch to see", about: "Words under a panel" },
  final: { name: "Closing words", about: "The last thing they read" },
};

export const VARIANT_NAMES: Named = {
  cover: "Photo first",
  split: "Side by side",
  "type-first": "Words first",
  paper: "On paper",
  editorial: "Large type",
  envelope: "In an envelope",
  grid: "Grid",
  stack: "Pile of prints",
  "film-strip": "Film strip",
  carousel: "One at a time",
  single: "Full width",
  minimal: "Small and quiet",
  feature: "Photo and words",
  "photo-card": "Framed print",
  sequential: "One at a time",
  list: "A list",
  cards: "Cards",
  reading: "As reading",
  card: "On a card",
  chronological: "Down the page",
  chapters: "One at a time",
  tap: "A tap",
  seal: "A wax seal",
  quiet: "Quiet",
  grand: "Large",
  panel: "A panel",
};

export const LAYOUT_NAMES: Record<Layout, { name: string; about: string }> = {
  stack: { name: "One below another", about: "Reads straight down" },
  split: { name: "Side by side", about: "Two columns when there’s room, one on a phone" },
  grid: { name: "Grid", about: "Evenly spaced when there’s room, one column on a phone" },
  "full-bleed": { name: "Edge to edge", about: "An opening’s photo fills the screen" },
  sequence: { name: "One at a time", about: "Each tap brings the next piece" },
};

export const FONT_NAMES: Named = {
  cormorant: "Tall, classic",
  newsreader: "Like a book",
  manrope: "Plain, modern",
  caveat: "Caveat, handwritten",
  bebas: "Bebas Neue, tall capitals",
  fraunces: "Fraunces, rounded serif",
};
export const MOTION_NAMES: Named = {
  none: "Nothing moves",
  fade: "Fade in",
  slide: "Slide up",
  stagger: "One after another",
  "page-turn": "Turn the page",
  typewriter: "Words arrive one by one",
  "cinematic-zoom": "Slow zoom",
  stack: "Laid down like prints",
  seal: "Pressed in",
  parallax: "Drift as they scroll",
};
export const INTENSITY_NAMES: Named = { none: "Still", subtle: "Gentle", expressive: "Bold" };
export const SCALE_NAMES: Named = { small: "Small", standard: "Normal", large: "Large" };
export const SPACING_NAMES: Named = { compact: "Close", regular: "Normal", airy: "Airy" };
export const WIDTH_NAMES: Named = { reading: "Narrow", wide: "Wide", full: "Full" };
export const ALIGN_NAMES: Named = { start: "Left", center: "Centre", end: "Right" };
export const FRAME_NAMES: Named = { none: "None", print: "White border", film: "Film frame" };
export const DECORATION_NAMES: Named = {
  none: "None",
  hairline: "Fine rules",
  mounts: "Album corners",
  letterbox: "Cinema bars",
  linen: "Linen paper",
  blocks: "Block of colour",
};

export const optionsOf = <T extends string>(ids: readonly T[], names: Named) =>
  ids.map((value) => ({ value, label: names[value] ?? value }));

import { atelierKey } from "../atelier/collection";
import type { Design } from "../atelier/catalog.mjs";
import { palette, template, type Colors } from "../registry";
import type { Appearance, Card, Theme } from "../schemas";

// How something looks, with nothing left to inherit: the template's defaults,
// then the design, the chapter, the scene and the block, each laid over the
// last. The same order the API settles a chapter in when it is published.

export type Look = {
  atelier?: Design;
  /** How a made card is arranged. */
  card?: Card;
  quiet?: boolean;
  colors: Colors;
  heading: Theme["heading_font"];
  body: Theme["body_font"];
  scale: NonNullable<Appearance["scale"]>;
  spacing: NonNullable<Appearance["spacing"]>;
  width: NonNullable<Appearance["width"]>;
  align: NonNullable<Appearance["align"]>;
  frame: NonNullable<Appearance["frame"]>;
  decoration: NonNullable<Appearance["decoration_id"]>;
  motion: Theme["motion"];
  intensity: Theme["intensity"];
  delay: number;
  duration?: number;
};

const PLAIN: Colors = { paper: "#fbf6ef", ink: "#24201f", muted: "#6e6460", accent: "#5b2a4a" };

/** Lays what one scope changes over what it inherits. */
export function over(look: Look, a: Appearance | undefined): Look {
  if (!a) return look;
  // Custom colours win over a palette named at the same scope.
  const colors = a.colors ?? (a.palette_id ? palette(a.palette_id)?.colors : undefined);
  return {
    ...look,
    colors: colors ?? look.colors,
    heading: a.heading_font ?? look.heading,
    body: a.body_font ?? look.body,
    scale: a.scale ?? look.scale,
    spacing: a.spacing ?? look.spacing,
    width: a.width ?? look.width,
    align: a.align ?? look.align,
    frame: a.frame ?? look.frame,
    decoration: a.decoration_id ?? look.decoration,
    motion: a.motion ?? look.motion,
    delay: a.delay_ms ?? look.delay,
    duration: a.duration_ms ?? look.duration,
  };
}

export function lookOf(
  theme: Omit<Theme, "template_id"> & { template_id: string },
  chapter?: Appearance,
): Look {
  const base = template(theme.template_id, theme.template_version)?.theme.appearance;
  const look: Look = {
    colors: palette(theme.palette_id)?.colors ?? PLAIN,
    heading: theme.heading_font,
    body: theme.body_font,
    scale: "standard",
    spacing: "regular",
    width: "reading",
    align: "start",
    frame: "none",
    decoration: "none",
    motion: theme.motion,
    intensity: theme.intensity,
    delay: 0,
  };
  const resolved = over(
    over(over(look, base as Appearance | undefined), theme.appearance),
    chapter,
  );
  return {
    ...resolved,
    atelier: atelierKey(theme.template_id, theme.template_version),
    card: theme.design,
    quiet: theme.quiet,
  };
}

// --- reading the colours ---

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Enough to read words by (WCAG AA). */
const READABLE = 4.5;

/** The two inks words are set in that are too faint on this paper. */
export const faintInks = (c: Colors) =>
  (["ink", "muted", "accent"] as const).filter((k) => contrast(c[k], c.paper) < READABLE);

/** The same colours with each faint ink swapped for one that can be read. */
export function readable(c: Colors): Colors {
  const dark = contrast("#1a1614", c.paper) >= contrast("#ffffff", c.paper);
  const strong = dark ? "#1a1614" : "#ffffff";
  const out = { ...c };
  for (const k of faintInks(c)) out[k] = strong;
  return out;
}

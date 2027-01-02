import type { PhotoRef } from "../blocks/content";
import { template } from "../registry";
import type { ReaderAsset, ReaderBlock } from "../schemas";
import type { Look } from "../renderer/look";
import { designs, type Design, type Style } from "./catalog.mjs";
import type { ArtPhoto, ArtScene } from "./render.mjs";

export const ASSET_ROOT = "/studio/atelier/v1";

export function atelierKey(id: string, version: number): Design | undefined {
  if (version !== 1 || !id.startsWith("atelier-")) return undefined;
  const key = id.slice("atelier-".length);
  return Object.hasOwn(designs, key) ? (key as Design) : undefined;
}

/** Made of colour alone, so these are drawn in whichever colours are chosen. */
export const takesColours = (key: Design) => key === "party" || key === "made";

/** What a photo on the front is put in place of, for the looks that have a picture of their own. */
export const OWN_PICTURE: Partial<Record<Design, string>> = {
  bloom: "the flowers",
  print: "the Paris photo",
  tide: "the shoreline",
  orbit: "the star field",
  candle: "the candle",
};

/** The same for a closing page, where a photo takes the whole of the artwork's place. */
export const LAST_PICTURE: typeof OWN_PICTURE = { ...OWN_PICTURE, ribbon: "the ribbon" };

const SCALE = { small: 0.88, standard: 1, large: 1.18 };

export function artStyle(key: Design, look: Look): Style {
  const usual = template(`atelier-${key}`)?.theme.appearance.scale as Look["scale"] | undefined;
  return {
    key,
    version: 1,
    heading: look.heading,
    // Each look is drawn at the size it is set to, so only a change moves it.
    scale: SCALE[look.scale] / SCALE[usual ?? look.scale],
    sound: !look.quiet && designs[key].sound !== "",
    motion: look.motion !== "none" && look.intensity !== "none",
    ...(key === "made" && look.card && { card: look.card }),
  };
}

/** A zoomed photo shows the same part of itself here as it does anywhere else. */
function framing({ focal, crop, fit }: PhotoRef): ArtPhoto["css"] {
  if (fit === "contain") return { objectFit: "contain" };
  const origin = (from: number, size: number) => `${size < 1 ? (from / (1 - size)) * 100 : 50}%`;
  return {
    ...(focal && { objectPosition: `${focal.x * 100}% ${focal.y * 100}%` }),
    ...(crop && {
      scale: `${1 / crop.width} ${1 / crop.height}`,
      transformOrigin: `${origin(crop.x, crop.width)} ${origin(crop.y, crop.height)}`,
      // Some covers hold the photo in a frame that doesn't cut it off.
      clipPath: `inset(${[crop.y, 1 - crop.x - crop.width, 1 - crop.y - crop.height, crop.x]
        .map((n) => `${Math.max(0, n) * 100}%`)
        .join(" ")})`,
    }),
  };
}

/**
 * A block as a page of the collection, or nothing when it is a kind the
 * collection has no page for. How it was edited never decides that: a front
 * page keeps its artwork whatever colours, size or spacing are picked, and
 * while its words are being rewritten.
 */
export function artScene(
  look: Look,
  block: ReaderBlock | undefined,
  findPhoto: (id: string) => ReaderAsset | undefined = () => undefined,
): ArtScene | undefined {
  if (!block || block.kind === "unreadable" || block.version !== 1) return;
  if (block.kind === "hero") {
    const ref = block.props.photo;
    const asset = ref && findPhoto(ref.asset_id);
    return {
      kind: "cover",
      title: block.props.title,
      eyebrow: block.props.subtitle ?? "",
      ...(ref &&
        asset && {
          photo: {
            src: `${asset.url}?w=1200`,
            alt: ref.alt,
            css: framing(ref),
            caption: ref.caption,
          },
        }),
    };
  }
  if (block.kind === "letter") {
    return {
      kind: "letter",
      greeting: block.props.heading ?? "",
      paragraphs: block.props.paragraphs,
      body: look.body,
    };
  }
  // Its photo is part of what it says, and the closing page has no room for one.
  if (block.kind === "final" && !block.props.photo)
    return { kind: "final", end: block.props.message };
}

/**
 * What of a page is the collection's own artwork. A front page keeps it with
 * other things under it; a letter or a closing has to have the page to itself.
 */
export function artOf(
  look: Look,
  blocks: readonly ReaderBlock[],
  photo?: (id: string) => ReaderAsset | undefined,
) {
  const first = blocks[0];
  if (!look.atelier || !first || first.kind === "unreadable") return;
  if (blocks.length > 1 && first.kind !== "hero") return;
  const plate = artScene(look, first, photo);
  return plate && { plate, style: artStyle(look.atelier, look), block: first };
}

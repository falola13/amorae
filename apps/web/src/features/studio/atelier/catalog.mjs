import words from "../contract/atelier.json";
import manifest from "../contract/manifest.json";

// Values in this file are presentation defaults, never a source of released content.
export function freezeTree(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freezeTree);
    Object.freeze(value);
  }
  return value;
}
const CARD = Object.fromEntries(
  Object.entries(manifest.card).map(([part, choices]) => [part, choices.map((c) => c.id)]),
);
export const faces = freezeTree({
  cormorant: "Cormorant Garamond",
  caveat: "Caveat",
  bebas: "Bebas Neue",
  newsreader: "Newsreader",
  fraunces: "Fraunces",
  manrope: "Manrope",
});
export const designs = freezeTree({
  bloom: {
    name: "In Full Bloom",
    occasion: "Birthday",
    version: 1,
    family: "botanical",
    heading: "cormorant",
    body: "newsreader",
    art: "vase.png",
    sound: "Garden birds",
    motion: "fade",
    text: words.bloom,
  },
  print: {
    name: "Postmarked",
    occasion: "Valentine’s Day",
    version: 1,
    family: "memory-book",
    heading: "caveat",
    body: "newsreader",
    art: "paris.jpg",
    sound: "Camera & paper",
    motion: "page-turn",
    text: words.print,
  },
  tide: {
    name: "Slow Sundays",
    occasion: "Anniversary",
    version: 1,
    family: "cinema",
    heading: "bebas",
    body: "manrope",
    art: "shore.jpg",
    sound: "Breaking waves",
    motion: "cinematic-zoom",
    text: words.tide,
  },
  orbit: {
    name: "Our Little Universe",
    occasion: "Just because",
    version: 1,
    family: "editorial",
    heading: "newsreader",
    body: "newsreader",
    art: "stars.jpg",
    sound: "Glass chimes",
    motion: "stagger",
    text: words.orbit,
  },
  // These four have no sound of their own.
  snap: {
    name: "Your photo",
    occasion: "Any day",
    version: 1,
    family: "minimalist",
    heading: "manrope",
    body: "manrope",
    art: "tower.jpg",
    sound: "",
    motion: "cinematic-zoom",
    text: words.snap,
  },
  party: {
    name: "Party",
    occasion: "Birthday",
    version: 1,
    family: "creative",
    heading: "bebas",
    body: "manrope",
    art: "paper.svg",
    sound: "",
    motion: "stagger",
    text: words.party,
  },
  ribbon: {
    name: "Ribbon and roses",
    occasion: "Valentine’s Day",
    version: 1,
    family: "botanical",
    heading: "fraunces",
    body: "newsreader",
    art: "ribbon.webp",
    sound: "",
    motion: "fade",
    text: words.ribbon,
  },
  candle: {
    name: "By candlelight",
    occasion: "Anniversary",
    version: 1,
    family: "cinema",
    heading: "cormorant",
    body: "newsreader",
    art: "candle.webp",
    sound: "",
    motion: "fade",
    text: words.candle,
  },
  made: {
    name: "Made for you",
    occasion: "Any day",
    version: 1,
    family: "creative",
    heading: "fraunces",
    body: "manrope",
    art: "paper.svg",
    sound: "",
    motion: "stagger",
    text: words.made,
  },
});
export const plainCard = freezeTree({
  layout: "window",
  pattern: "plain",
  strength: "soft",
  case: "as-is",
  size: "big",
  tilt: "none",
  edge: "none",
});
/** Becomes class names, so each part has to be one of ours. */
const cardOf = (card) =>
  Object.fromEntries(
    Object.entries(plainCard).map(([part, plain]) => [
      part,
      CARD[part].includes(card?.[part]) ? card[part] : plain,
    ]),
  );
export function styleOf(d) {
  if (!(
    d &&
    d.version === 1 &&
    typeof d.key === "string" &&
    Object.hasOwn(designs, d.key) &&
    typeof d.heading === "string" &&
    Object.hasOwn(faces, d.heading) &&
    typeof d.sound === "boolean" &&
    typeof d.motion === "boolean"
  ))
    throw new TypeError("Invalid Atelier artwork style.");
  return {
    key: d.key,
    version: 1,
    heading: d.heading,
    sound: d.sound,
    motion: d.motion,
    scale: Number.isFinite(d.scale) ? Math.min(2, Math.max(0.5, d.scale)) : 1,
    ...(d.key === "made" && { card: cardOf(d.card) }),
  };
}

export type Design =
  "bloom" | "print" | "tide" | "orbit" | "snap" | "party" | "ribbon" | "candle" | "made";
import type { Card } from "../schemas";
export type Face = "cormorant" | "caveat" | "bebas" | "newsreader" | "manrope" | "fraunces";
export type Style = {
  key: Design;
  version: 1;
  heading: Face;
  sound: boolean;
  motion: boolean;
  /** How much larger or smaller than usual the words are. */
  scale?: number;
  card?: Card;
};
export type Words = {
  title: string;
  eyebrow: string;
  greeting: string;
  letter: string;
  end: string;
};
export type Family =
  "botanical" | "memory-book" | "cinema" | "editorial" | "minimalist" | "creative";
export type Motion = "fade" | "page-turn" | "cinematic-zoom" | "stagger";
export const designs: Readonly<
  Record<
    Design,
    Readonly<{
      name: string;
      occasion: string;
      version: 1;
      family: Family;
      heading: Face;
      body: "newsreader" | "manrope";
      art: string;
      sound: string;
      motion: Motion;
      text: Readonly<Words>;
    }>
  >
>;
/** What a made card is before anyone has designed it. */
export const plainCard: Readonly<Card>;
export function styleOf(input: unknown): Style;

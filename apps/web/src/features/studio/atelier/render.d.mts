import type { Style } from "./catalog.mjs";
/** `css` is how it sits in its frame: which part stays in view, and how close. */
export type ArtPhoto = {
  src: string;
  alt: string;
  css?: Record<string, string>;
  caption?: string;
};
export type ArtScene = (
  | { kind: "cover"; title: string; eyebrow: string; photo?: ArtPhoto }
  | { kind: "letter"; greeting: string; paragraphs: string[]; body: "newsreader" | "manrope" }
  | { kind: "final"; end: string }
  /** When and where, for a flyer. Anything left empty isn’t there. */
  | { kind: "details"; day: string; time: string; place: string; reply: string }
) & { photo?: ArtPhoto };
export type Builder<N> = (
  tag: string,
  props: Record<string, unknown>,
  ...children: (N | string)[]
) => N;
export function artwork<N>(
  h: Builder<N>,
  style: Style,
  scene: ArtScene,
  asset: (path: string) => string,
  animated?: boolean,
): N;
export function posterLines(title: string): string[];
export function fitArtwork(root: HTMLElement): () => void;

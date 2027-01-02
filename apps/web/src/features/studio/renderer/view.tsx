"use client";

import { createContext, use, useState, type CSSProperties, type ReactNode } from "react";

import { cx } from "@/components/ui/kit";
import type { PhotoRef } from "../blocks/content";
import type { ReaderAsset } from "../schemas";
import { bebas, caveat, FACES, newsreader } from "./fonts";
import { contrast, readable, type Look } from "./look";
import s from "./studio.module.css";

/** What a block needs to know about where it is being shown. */
export type Scope = {
  look: Look;
  /** Nothing moves: their choice, or the editor's canvas. */
  still: boolean;
  photo: (id: string) => ReaderAsset | undefined;
  /** When the finale opens, while there is a countdown to show. */
  endsAt?: number;
  /** The server's clock, or the preview's pretend one. */
  now: number;
};

const ScopeContext = createContext<Scope | null>(null);
export const ScopeProvider = ScopeContext.Provider;

export function useScope(): Scope {
  const scope = use(ScopeContext);
  if (!scope) throw new Error("a Studio block was drawn outside a scene");
  return scope;
}

const SCALE = { small: 0.88, standard: 1, large: 1.18 };
const AIR = { compact: 0.6, regular: 1, airy: 1.6 };
const WIDTH = { reading: "34rem", wide: "52rem", full: "100%" };

/** A look as the variables studio.module.css reads. */
export function lookStyle(look: Look): CSSProperties {
  // What they see can always be read, whatever colours were chosen. The
  // editor says so when it has to step in.
  const c = readable(look.colors);
  const expressive = look.intensity === "expressive";
  return {
    "--s-paper": c.paper,
    "--s-ink": c.ink,
    "--s-muted": c.muted,
    "--s-accent": c.accent,
    // A letter's sheet is a lighter paper, so a pale ink needs a dark one there.
    "--s-sheet-ink": contrast(c.ink, mixWhite(c.paper)) >= 4.5 ? c.ink : "#1a1614",
    "--s-head": FACES[look.heading],
    "--s-body": FACES[look.body],
    "--s-scale": SCALE[look.scale],
    "--s-air": AIR[look.spacing],
    "--s-width": WIDTH[look.width],
    "--s-align": look.align,
    "--s-dur": `${look.duration ?? (expressive ? 700 : 360)}ms`,
    "--s-delay": `${look.delay}ms`,
    "--s-far": expressive ? "36px" : "14px",
    "--s-turn": expressive ? "-14deg" : "-5deg",
    colorScheme: contrast(c.paper, "#ffffff") > contrast(c.paper, "#000000") ? "dark" : "light",
  } as CSSProperties;
}

/** The sheet's colour in studio.module.css: 88% of the paper, the rest white. */
const mixWhite = (hex: string) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.88 + 255 * 0.12)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** Paints a look, and everything inside takes it. */
export function LookBox({
  look,
  still,
  page = true,
  className,
  children,
}: {
  look: Look;
  still?: boolean;
  page?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        newsreader.variable,
        bebas.variable,
        caveat.variable,
        s.look,
        page && s.page,
        (still || look.intensity === "none" || look.motion === "none") && s.still,
        className,
      )}
      data-decoration={look.decoration}
      style={lookStyle(look)}
    >
      {children}
    </div>
  );
}

const WIDTHS = [480, 1200, 2000];
/** A phone photo held upright. Any taller and its words fall off the screen. */
const TALLEST = 3 / 4;

/** One photograph, drawn as its author placed it. Broken, it says what it was. */
export function Photo({
  photo,
  ratio,
  className,
}: {
  photo: PhotoRef;
  /** Width over height. Its own shape when left out. */
  ratio?: number;
  className?: string;
}) {
  const { look, photo: find } = useScope();
  const asset = find(photo.asset_id);
  const [failed, setFailed] = useState<string | null>(null);
  const crop = photo.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const own =
    asset?.width && asset.height
      ? (asset.width * crop.width) / (asset.height * crop.height)
      : undefined;
  const focal = photo.focal ?? { x: 0.5, y: 0.5 };
  const gone = !asset || failed === asset.url;
  return (
    <figure className={cx(s.figure, className)} data-frame={look.frame}>
      <span className={s.photo} style={{ aspectRatio: ratio ?? Math.max(own ?? 4 / 5, TALLEST) }}>
        {gone ? (
          <span className={s.missing}>
            {asset ? (
              <button
                type="button"
                className={cx(s.button, s.quiet)}
                aria-label={photo.alt ? `Show the photo again: ${photo.alt}` : undefined}
                onClick={() => setFailed(null)}
              >
                Show the photo again
              </button>
            ) : (
              photo.alt || "A photo"
            )}
          </span>
        ) : (
          // Not next/image: its optimiser would fetch, and keep, a private photograph.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`${asset.url}?w=1200`}
            srcSet={WIDTHS.map((w) => `${asset.url}?w=${w} ${w}w`).join(", ")}
            sizes="(min-width: 800px) 800px, 100vw"
            alt={photo.alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(asset.url)}
            style={{
              objectFit: photo.fit ?? "cover",
              objectPosition: `${focal.x * 100}% ${focal.y * 100}%`,
              ...(photo.crop && {
                inset: "auto",
                width: `${100 / crop.width}%`,
                height: `${100 / crop.height}%`,
                left: `${(-crop.x / crop.width) * 100}%`,
                top: `${(-crop.y / crop.height) * 100}%`,
                maxWidth: "none",
              }),
            }}
          />
        )}
      </span>
      {photo.caption && <figcaption className={cx(s.note, "mt-2")}>{photo.caption}</figcaption>}
    </figure>
  );
}

/** However long the words, they have all arrived by now. */
const TYPED_MS = 3500;

/** Words that arrive one at a time, when the design asks for that. */
export function Words({ children }: { children: string }) {
  const { look, still } = useScope();
  if (still || look.motion !== "typewriter" || look.intensity === "none") return children;
  const parts = children.split(/(\s+)/);
  const each = Math.min(70, TYPED_MS / Math.max(1, parts.length / 2));
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      p
    ) : (
      <span key={i} className={s.word} style={{ "--w": `${(i / 2) * each}ms` } as CSSProperties}>
        {p}
      </span>
    ),
  );
}

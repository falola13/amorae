"use client";

import { createElement, useEffect, useRef, type ReactElement, type ReactNode } from "react";

import { bebas, caveat, newsreader } from "../renderer/fonts";
import type { Style } from "./catalog.mjs";
import { ASSET_ROOT } from "./collection";
import { artwork, fitArtwork, type ArtScene, type Builder } from "./render.mjs";
import "./artwork.css";

const h: Builder<ReactElement> = (tag, props, ...children) =>
  createElement(tag, props, ...children);

export function Artwork({
  style,
  scene,
  animated = false,
  thumbnail = false,
  onPhotoError,
  note,
}: {
  style: Style;
  scene: ArtScene;
  animated?: boolean;
  thumbnail?: boolean;
  onPhotoError?: (src: string) => void;
  /** Said under the page rather than on it. */
  note?: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (frame.current) return fitArtwork(frame.current);
  }, [style, scene]);

  return (
    <div className={`at-frame ${newsreader.variable} ${caveat.variable} ${bebas.variable}`}>
      <div
        ref={frame}
        aria-hidden={thumbnail || undefined}
        onErrorCapture={(event) => {
          if (
            scene.photo &&
            event.target instanceof HTMLImageElement &&
            event.target.classList.contains("at-photo")
          )
            onPhotoError?.(scene.photo.src);
        }}
      >
        {artwork(h, style, scene, (path) => `${ASSET_ROOT}/${path}`, animated)}
      </div>
      {(note || (scene.photo?.caption && !thumbnail)) && (
        <p className="at-credit">{note ?? scene.photo?.caption}</p>
      )}
      {style.key === "orbit" &&
        (scene.kind === "cover" || scene.kind === "final") &&
        !scene.photo && (
          <p className={thumbnail ? "at-credit at-short" : "at-credit"}>
            ESA/Hubble &amp; NASA ·{" "}
            {thumbnail ? (
              "CC BY 4.0"
            ) : (
              <a
                href="https://creativecommons.org/licenses/by/4.0/"
                rel="noreferrer"
                target="_blank"
              >
                CC BY 4.0
              </a>
            )}{" "}
            · Cropped, tinted and overlaid
          </p>
        )}
    </div>
  );
}

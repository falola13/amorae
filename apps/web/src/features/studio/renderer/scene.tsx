"use client";

import { Fragment, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";

import { cx } from "@/components/ui/kit";
import { Artwork } from "../atelier/artwork";
import { artOf } from "../atelier/collection";
import { views } from "../blocks/views";
import type { ReaderBlock, Scene } from "../schemas";
import { over } from "./look";
import s from "./studio.module.css";
import { LookBox, lookStyle, ScopeProvider, useScope } from "./view";

export function BlockView({ block, index = 0 }: { block: ReaderBlock; index?: number }) {
  const scope = useScope();
  if (block.kind === "unreadable")
    return (
      <div className={cx(s.sheet, "text-center")} role="note">
        There’s something here this version of Amorae can’t show yet. Refresh the app to see it.
      </div>
    );
  const look = over(scope.look, block.appearance);
  const own = block.appearance?.colors || block.appearance?.palette_id;
  // A kind and its props are checked together when the block is parsed.
  const View = views[block.kind] as ComponentType<{ p: unknown; variant: string }>;
  // One after another when the design says so, and always a beat apart.
  const wait = look.delay + (look.motion === "stagger" ? 140 : 60) * Math.min(index, 8);
  return (
    <ScopeProvider value={{ ...scope, look }}>
      <div
        data-kind={block.kind}
        data-motion={look.motion}
        data-decoration={look.decoration}
        className={cx(block.appearance && s.look, s.move, own && s.card)}
        style={
          {
            ...(block.appearance && lookStyle(look)),
            "--s-delay": `${wait}ms`,
          } as CSSProperties
        }
      >
        <View p={block.props} variant={block.variant} />
      </div>
    </ScopeProvider>
  );
}

/** One scene, filling whatever holds it. `upTo` shows a sequence part way. */
export function SceneView({
  scene,
  blocks,
  upTo,
  className,
  wrap,
  animated = false,
}: {
  scene: Scene;
  blocks: ReaderBlock[];
  upTo?: number;
  className?: string;
  animated?: boolean;
  /** The editor's own handles, put around each block from outside. */
  wrap?: (block: ReaderBlock, drawn: ReactNode) => ReactNode;
}) {
  const scope = useScope();
  const look = over(scope.look, scene.appearance);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const shown = upTo === undefined ? blocks : blocks.slice(0, upTo);
  // The front page's own look goes on over the page's, as it does for any block.
  const top = shown[0];
  const near = top && top.kind !== "unreadable" ? over(look, top.appearance) : look;
  const art = artOf(near, shown, scope.photo);
  const rest = art ? shown.slice(1) : shown;
  const others = rest.length > 0 && (
    <div className={s.scene} data-decoration={look.decoration}>
      <div className={s.blocks} data-layout={scene.layout}>
        {rest.map((b, i) => {
          const drawn = <BlockView block={b} index={upTo === undefined ? i : 0} />;
          return <Fragment key={b.id}>{wrap ? wrap(b, drawn) : drawn}</Fragment>;
        })}
      </div>
    </div>
  );
  if (art) {
    const failed = art.plate.photo && art.plate.photo.src === failedPhoto;
    const drawn = (
      <Artwork
        style={art.style}
        scene={failed ? { ...art.plate, photo: undefined } : art.plate}
        animated={animated && !scope.still}
        onPhotoError={(src) => setFailedPhoto(src)}
        note={
          failed && (
            <>
              The photo didn’t load.{" "}
              <button type="button" onClick={() => setFailedPhoto(undefined)}>
                Show it again
              </button>
            </>
          )
        }
      />
    );
    const page = (
      <div className="at-full grid justify-center">{wrap ? wrap(art.block, drawn) : drawn}</div>
    );
    return (
      <ScopeProvider value={{ ...scope, look }}>
        <LookBox look={near} still={scope.still} className={className}>
          {others ? (
            <div>
              {page}
              {others}
            </div>
          ) : (
            page
          )}
        </LookBox>
      </ScopeProvider>
    );
  }
  return (
    <ScopeProvider value={{ ...scope, look }}>
      <LookBox look={look} still={scope.still} className={className}>
        {others || <div className={s.scene} data-decoration={look.decoration} />}
      </LookBox>
    </ScopeProvider>
  );
}

export const blocksOf = (scene: Scene, all: readonly ReaderBlock[]): ReaderBlock[] =>
  scene.block_ids.flatMap((id) => all.find((b) => b.id === id) ?? []);

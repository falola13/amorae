"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "@/components/ui/kit";
import { blocksOf, SceneView } from "../renderer/scene";
import { chapterScope } from "../renderer/stage";
import { ScopeProvider } from "../renderer/view";
import type { Chapter } from "../schemas";

/** A phone's page, drawn at its own size and then made to fit the room there is. */
const WIDE = 360;
const TALL = 556;

/** A small phone screen holding whatever is given to it. */
export function Phone({
  className,
  label,
  tall = TALL,
  children,
}: {
  className?: string;
  /** How tall the page is, for one that isn’t a phone’s own shape. */
  tall?: number;
  label: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setZoom(el.clientHeight / tall);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, [tall]);
  return (
    <div
      ref={box}
      role="group"
      aria-label={label}
      className={cx("relative shrink-0 overflow-hidden rounded-[18px] shadow-lift", className)}
      style={{ aspectRatio: `${WIDE} / ${tall}` }}
    >
      {zoom > 0 && (
        <div
          className="relative overflow-hidden"
          style={{ width: WIDE, height: tall, zoom } as React.CSSProperties}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** One page exactly as they'll see it, changing as it is changed. */
export function LivePage({
  chapter,
  scene: id,
  now,
  endsAt,
  follow,
  animated,
}: {
  chapter: Chapter;
  scene: string;
  now: number;
  endsAt?: number;
  /** Changes as they type, to keep the newest line in sight. */
  follow?: string;
  animated?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const before = useRef(follow);
  useEffect(() => {
    if (before.current === follow) return;
    before.current = follow;
    const pane = box.current?.querySelector(".at-letterScroll") ?? box.current;
    pane?.scrollTo({ top: pane.scrollHeight });
  }, [follow]);
  const scene = chapter.scenes.find((s) => s.id === id);
  if (!scene) return null;
  return (
    <ScopeProvider value={chapterScope(chapter, { still: !animated, now, endsAt })}>
      <div ref={box} className="h-full overflow-y-auto overflow-x-hidden [scrollbar-width:none]">
        <SceneView
          scene={scene}
          blocks={blocksOf(scene, chapter.blocks)}
          animated={animated}
          className="grid min-h-full [&>div]:min-h-full"
        />
      </div>
    </ScopeProvider>
  );
}

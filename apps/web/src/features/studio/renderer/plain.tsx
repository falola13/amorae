"use client";

import { cx } from "@/components/ui/kit";
import { photosOf, wordsOf } from "../blocks/content";
import type { Chapter } from "../schemas";
import { BlockView } from "./scene";
import s from "./studio.module.css";
import { LookBox, Photo, ScopeProvider, useScope } from "./view";

/**
 * A chapter with the design taken off: every word and photograph in order,
 * nothing folded shut, nothing timed, nothing moving.
 */
export function PlainChapter({ chapter }: { chapter: Chapter }) {
  const scope = useScope();
  const look = {
    ...scope.look,
    heading: "manrope" as const,
    body: "manrope" as const,
    align: "start" as const,
    width: "reading" as const,
    motion: "none" as const,
    decoration: "none" as const,
    frame: "none" as const,
  };
  return (
    <ScopeProvider value={{ ...scope, look, still: true }}>
      <LookBox look={look} still className="min-h-full">
        <div className="mx-auto flex max-w-[34rem] flex-col gap-8 px-6 py-8">
          {chapter.blocks.map((b) => {
            // These two only mean something when they work.
            if (b.kind === "unreadable" || b.kind === "quiz" || b.kind === "countdown")
              return <BlockView key={b.id} block={b} />;
            return (
              <section key={b.id} className={cx(s.prose)}>
                {photosOf(b).map((p) => (
                  <Photo key={p.asset_id} photo={p} />
                ))}
                {(b.kind === "gallery" ? [] : wordsOf(b)).map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </section>
            );
          })}
        </div>
      </LookBox>
    </ScopeProvider>
  );
}

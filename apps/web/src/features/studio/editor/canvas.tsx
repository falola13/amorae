"use client";

import { Fragment, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { Button, cx, EmptyState } from "@/components/ui/kit";
import { isBlank } from "../blocks/content";
import { chapterOf } from "../project";
import { blocksOf, SceneView } from "../renderer/scene";
import { chapterScope } from "../renderer/stage";
import { ScopeProvider } from "../renderer/view";
import { planOf } from "../schedule";
import type { ReaderBlock, Release } from "../schemas";
import { blockLine } from "./build-panels";
import { useEditing } from "./context";
import { nameOf, whenOf } from "./frame";
import { KIND_NAMES, LAYOUT_NAMES } from "./words";

/** The open chapter, drawn by the same renderer they'll see it in, with handles over it. */
export function Canvas({ selected, phone }: { selected?: string; phone: boolean }) {
  const { doc, chapter, assets, opened, show } = useEditing();
  const release = doc.releases.find((r) => r.id === chapter);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    // After the panel has taken its share of the screen.
    const t = setTimeout(
      () =>
        box.current
          ?.querySelector(`[data-block="${selected}"]`)
          ?.scrollIntoView({ block: "nearest" }),
      60,
    );
    return () => clearTimeout(t);
  }, [selected]);

  if (!release)
    return (
      <div className="flex grow flex-col justify-center overflow-y-auto px-6 py-10">
        <EmptyState
          ghost="frames"
          title="Nothing in it yet"
          text="Put one thing in and it opens on the day. Or plan several days first."
          cta={
            <div className="flex w-full max-w-[320px] flex-col gap-1">
              <Button icon="plus" onClick={() => show({ on: "add", release: "" })}>
                Add something
              </Button>
              <Button variant="text" onClick={() => show({ on: "days" })}>
                Plan the days
              </Button>
            </div>
          }
        />
      </div>
    );

  const shown = chapterOf(doc, release, assets);
  return (
    <div
      ref={box}
      className="min-h-0 grow overflow-y-auto overflow-x-hidden overscroll-contain bg-photo"
    >
      <div className={cx("mx-auto flex min-h-full flex-col", phone && "max-w-[400px]")}>
        <ChapterBar release={release} locked={opened.has(release.id)} />
        <ChapterScenes
          release={release}
          chapter={shown}
          locked={opened.has(release.id)}
          selected={selected}
        />
      </div>
    </div>
  );
}

function ChapterBar({ release, locked }: { release: Release; locked: boolean }) {
  const { show } = useEditing();
  return (
    <button
      type="button"
      onClick={() => show({ on: "chapter", id: release.id })}
      className="press flex min-h-12 w-full items-center gap-2 bg-surface px-5 py-1.5 text-left"
    >
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate text-[15px] font-semibold">{nameOf(release)}</span>
        <span className="text-support text-stone">
          {locked ? `Opened ${whenOf(release)}` : `Opens ${whenOf(release)}`}
        </span>
      </span>
      <Icon name={locked ? "lock" : "sliders"} size={18} className="shrink-0 text-stone" />
    </button>
  );
}

function ChapterScenes({
  release,
  chapter,
  locked,
  selected,
}: {
  release: Release;
  chapter: ReturnType<typeof chapterOf>;
  locked: boolean;
  selected?: string;
}) {
  const { doc, show } = useEditing();
  const [now] = useState(() => Date.now());
  const arranged = (release.scenes?.length ?? 0) > 0;
  const empty = !arranged && release.block_ids.length === 0;

  const handle = (b: ReaderBlock, drawn: React.ReactNode) => {
    const mine = doc.blocks.find((x) => x.id === b.id);
    if (!mine) return drawn;
    const name = KIND_NAMES[mine.kind].name;
    return (
      <div
        data-kind={mine.kind}
        data-block={mine.id}
        className="relative scroll-m-4"
        style={{ minHeight: 56 }}
      >
        {isBlank(mine) ? (
          <div className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-current p-5 text-center font-sans">
            <span className="font-semibold">{name}</span>
            <span className="text-support">Tap to fill it in</span>
          </div>
        ) : (
          <div inert className="contents">
            {drawn}
          </div>
        )}
        <button
          type="button"
          aria-label={
            locked ? `${name}, already opened` : `Edit ${name.toLowerCase()}: ${blockLine(mine)}`
          }
          aria-pressed={selected === mine.id}
          onClick={() =>
            show(locked ? { on: "chapter", id: release.id } : { on: "block", id: mine.id })
          }
          className={cx(
            "absolute -inset-2 z-10 rounded-[16px] outline-offset-0",
            selected === mine.id
              ? "outline-2 outline-white ring-[3px] ring-plum"
              : "hover:ring-2 hover:ring-plum/50 focus-visible:ring-[3px] focus-visible:ring-plum",
          )}
        />
      </div>
    );
  };

  return (
    <>
      <ScopeProvider
        value={chapterScope(chapter, {
          still: true,
          now,
          endsAt: planOf(doc).finalAt ?? undefined,
        })}
      >
        {chapter.scenes.map((scene, i) => (
          <Fragment key={scene.id}>
            {arranged && (
              <button
                type="button"
                disabled={locked}
                onClick={() => show({ on: "scene", release: release.id, id: scene.id })}
                className="press flex min-h-11 items-center justify-between gap-3 border-t border-line bg-surface px-5 text-left text-support font-semibold text-stone"
              >
                Part {i + 1} of {chapter.scenes.length} · {LAYOUT_NAMES[scene.layout].name}
                {!locked && <Icon name="sliders" size={16} />}
              </button>
            )}
            {scene.block_ids.length > 0 && (
              <SceneView
                scene={scene}
                blocks={blocksOf(scene, chapter.blocks)}
                wrap={handle}
                className={cx("grid", arranged ? "min-h-[60%]" : "grow")}
              />
            )}
            {arranged && !locked && (
              <AddHere onClick={() => show({ on: "add", release: release.id, scene: scene.id })} />
            )}
          </Fragment>
        ))}
      </ScopeProvider>
      {empty && !locked && (
        <div className="flex grow flex-col justify-center bg-bg px-6 py-10">
          <EmptyState
            ghost="lines"
            title="Nothing in this one yet"
            text="A letter, a photo, one line. Whatever you put here opens together."
            cta={
              <Button icon="plus" onClick={() => show({ on: "add", release: release.id })}>
                Add something here
              </Button>
            }
          />
        </div>
      )}
      {!arranged && !empty && !locked && (
        <AddHere onClick={() => show({ on: "add", release: release.id })} />
      )}
    </>
  );
}

const AddHere = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="press flex min-h-14 w-full shrink-0 items-center justify-center gap-2 bg-surface text-[15px] font-semibold text-plum"
  >
    <Icon name="plus" size={18} />
    Add something here
  </button>
);

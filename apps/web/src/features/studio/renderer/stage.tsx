"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import { useDialog } from "@/lib/hooks/use-dialog";
import { artOf } from "../atelier/collection";
import { OpeningCue } from "../atelier/opening-cue";
import { openingOf, showsCover } from "../project";
import { PRESENTATION_VERSION } from "../registry";
import type { Chapter, ReaderAsset } from "../schemas";
import { lookOf, over, type Look } from "./look";
import { Opening } from "./opening";
import { PlainChapter } from "./plain";
import { blocksOf, SceneView } from "./scene";
import s from "./studio.module.css";
import { lookStyle, ScopeProvider, type Scope } from "./view";

/** For a scene that moves on by itself and was never told when. */
const DWELL_MS = 6000;

/** How they like to read. Theirs to change, and never the design's business. */
export type Reading = { still: boolean; plain: boolean };

/** A scene, or part of one that is shown a piece at a time. */
type Step = { scene: number; upTo?: number };

export function stepsOf(chapter: Chapter): Step[] {
  return chapter.scenes.flatMap((scene, i): Step[] =>
    scene.layout === "sequence" && scene.block_ids.length > 1
      ? scene.block_ids.map((_, n) => ({ scene: i, upTo: n + 1 }))
      : [{ scene: i }],
  );
}

/** Where a chapter is shown, and what it needs to draw itself there. */
export function chapterScope(
  chapter: Chapter,
  rest: { still: boolean; now: number; endsAt?: number },
): Scope {
  const assets = new Map<string, ReaderAsset>(chapter.assets.map((a) => [a.id, a]));
  const look = lookOf(chapter.theme);
  if (chapter.presentation_version !== PRESENTATION_VERSION) look.atelier = undefined;
  return { look, photo: (id) => assets.get(id), ...rest };
}

/**
 * One chapter, filling the screen: a scene at a time, at the reader's pace.
 * A timed scene goes on by itself unless they pause it, leave the app, or have
 * asked for less motion.
 */
export function Stage({
  chapter,
  title,
  reading,
  onReading,
  now,
  endsAt,
  onClose,
  onFinish,
  footer,
  from,
}: {
  chapter: Chapter;
  title: string;
  reading: Reading;
  onReading: (r: Reading) => void;
  now: number;
  endsAt?: number;
  onClose: () => void;
  /** They reached the end. */
  onFinish?: () => void;
  /** Shown on the last scene, above the buttons. */
  footer?: ReactNode;
  /** Who it is from, said before it is opened. */
  from?: string;
}) {
  const steps = useMemo(() => stepsOf(chapter), [chapter]);
  const [at, setAt] = useState(0);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [options, setOptions] = useState(false);
  const opening = openingOf(chapter);
  const [openedRun, setOpenedRun] = useState<number | null>(null);
  // Still shut, and nothing behind it moves until it isn't.
  const shut = opening !== undefined && openedRun !== run && !reading.plain;
  const scroll = useRef<HTMLDivElement>(null);
  const dialog = useDialog(true, () => (options ? setOptions(false) : onClose()));

  const step = steps[Math.min(at, steps.length - 1)];
  const scene = step && chapter.scenes[step.scene];
  const last = at >= steps.length - 1;
  const scope = chapterScope(chapter, { still: reading.still, now, endsAt });
  const look: Look = over(scope.look, scene?.appearance);
  const sceneBlocks = scene ? blocksOf(scene, chapter.blocks) : [];
  const art = artOf(look, sceneBlocks);
  const cue =
    !reading.plain && art?.style.sound && art.plate.kind === "cover" ? art.style.key : undefined;
  const timed = scene?.advance === "timed" && !last && !reading.still && !reading.plain && !shut;

  const go = (to: number) => {
    setAt(Math.max(0, Math.min(steps.length - 1, to)));
  };

  useEffect(() => {
    if (!timed || paused || options) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      // Never on to the next while nobody is looking.
      if (!document.hidden)
        timer = setTimeout(
          () => setAt((n) => Math.min(steps.length - 1, n + 1)),
          scene.dwell_ms ?? DWELL_MS,
        );
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [timed, paused, options, scene, at, run, steps.length]);

  // A new scene starts at its top; one more piece of a sequence comes into view.
  const part = step?.upTo;
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    if (part && part > 1) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTo({ top: 0 });
  }, [at, run, part, reading.plain]);

  const finish = useRef(onFinish);
  useEffect(() => {
    finish.current = onFinish;
  });
  const ended = last || reading.plain;
  useEffect(() => {
    if (ended) finish.current?.();
  }, [ended]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const inField = (e.target as HTMLElement).closest("input, textarea, [role=group]");
      if (inField || reading.plain || shut) return;
      if (e.key === "ArrowRight") setAt((n) => Math.min(steps.length - 1, n + 1));
      if (e.key === "ArrowLeft") setAt((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [steps.length, reading.plain, shut]);

  const page = (scene: Chapter["scenes"][number] | undefined) =>
    scene && (
      <SceneView
        scene={scene}
        blocks={blocksOf(scene, chapter.blocks)}
        upTo={1}
        className="grid min-h-full [&>div]:min-h-full"
      />
    );

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className={cx(s.stage, "fixed inset-0 z-50 outline-none")}
      style={lookStyle(look)}
    >
      {shut && (
        <ScopeProvider value={{ ...scope, still: true }}>
          <Opening
            key={run}
            name={opening}
            from={from}
            still={reading.still}
            cover={page(chapter.scenes[0])}
            inside={page(chapter.scenes[1])}
            onDone={() => {
              setOpenedRun(run);
              // The front was on the outside, so they go straight in.
              if (showsCover(opening) && steps.length > 1) go(1);
            }}
          />
          <button
            type="button"
            className={cx(s.button, s.bare, s.icon, "!absolute left-3 z-20 !text-[#fbf7f0]")}
            style={{ top: "calc(var(--safe-top) + 6px)" }}
            onClick={onClose}
            aria-label="Close"
          >
            <Icon name="x" size={22} />
          </button>
        </ScopeProvider>
      )}
      <div className={s.bar} style={{ paddingTop: "calc(var(--safe-top) + 6px)" }}>
        <button
          type="button"
          className={cx(s.button, s.bare, s.icon)}
          onClick={onClose}
          aria-label="Close"
        >
          <Icon name="x" size={22} />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-support font-semibold">{title}</p>
        <button
          type="button"
          className={cx(s.button, s.bare, s.icon)}
          aria-label="Reading options"
          aria-expanded={options}
          onClick={() => setOptions(!options)}
        >
          <Icon name="sliders" size={22} />
        </button>
      </div>
      {options && (
        <div className="flex flex-wrap justify-center gap-2 px-4 pb-3 pt-1" role="group">
          <Option
            on={reading.still}
            onClick={() => onReading({ ...reading, still: !reading.still })}
          >
            Keep it still
          </Option>
          <Option
            on={reading.plain}
            onClick={() => onReading({ ...reading, plain: !reading.plain })}
          >
            Just the words and photos
          </Option>
          {!last && !reading.plain && (
            <Option
              onClick={() => {
                setOptions(false);
                go(steps.length - 1);
              }}
            >
              Skip to the end
            </Option>
          )}
        </div>
      )}
      {!reading.plain && chapter.scenes.length > 1 && (
        <div
          className={s.ticks}
          role="img"
          aria-label={`Part ${(step?.scene ?? 0) + 1} of ${chapter.scenes.length}`}
        >
          {chapter.scenes.map((x, i) => (
            <span key={x.id} data-done={i <= (step?.scene ?? 0)} />
          ))}
        </div>
      )}

      <ScopeProvider value={scope}>
        <div ref={scroll} className={s.scroll} tabIndex={0} aria-live="polite">
          {reading.plain || !scene ? (
            <PlainChapter chapter={chapter} />
          ) : (
            <SceneView
              key={`${scene.id}:${run}`}
              scene={scene}
              blocks={sceneBlocks}
              animated={at > 0 || run > 0}
              upTo={step.upTo}
              className="min-h-full [&>div]:min-h-full grid"
            />
          )}
        </div>
      </ScopeProvider>

      <div
        className="flex flex-col gap-3 px-4 pt-3 font-sans"
        style={{ paddingBottom: "calc(var(--safe-bottom) + 14px)" }}
      >
        {cue && <OpeningCue key={`${scene.id}:${run}`} design={cue} />}
        {ended && footer}
        <div className="mx-auto flex w-full max-w-[520px] items-center gap-2.5">
          {ended ? (
            <>
              {!reading.plain && steps.length > 1 && (
                <button
                  type="button"
                  className={cx(s.button, s.quiet, s.icon)}
                  aria-label="Back"
                  onClick={() => go(at - 1)}
                >
                  <Icon name="left" size={22} />
                </button>
              )}
              {!reading.plain && steps.length > 1 && (
                <button
                  type="button"
                  className={cx(s.button, s.quiet, "flex-1")}
                  onClick={() => {
                    setRun(run + 1);
                    setPaused(false);
                    go(0);
                  }}
                >
                  Play it again
                </button>
              )}
              <button type="button" className={cx(s.button, "flex-1")} onClick={onClose}>
                Done
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={cx(s.button, s.quiet, s.icon)}
                disabled={at === 0}
                aria-label="Back"
                onClick={() => go(at - 1)}
              >
                <Icon name="left" size={22} />
              </button>
              {timed && (
                <button
                  type="button"
                  className={cx(s.button, s.quiet)}
                  onClick={() => setPaused(!paused)}
                >
                  {paused ? "Carry on" : "Pause"}
                </button>
              )}
              <button type="button" className={cx(s.button, "flex-1")} onClick={() => go(at + 1)}>
                Next
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Option({
  on,
  onClick,
  children,
}: {
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cx(s.button, !on && s.quiet, "!min-h-11 !px-4 !text-support")}
      aria-pressed={on}
      onClick={onClick}
    >
      {on && <Icon name="check" size={18} />}
      {children}
    </button>
  );
}

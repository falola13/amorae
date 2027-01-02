"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Icon, type IconName } from "@/components/icons";
import { NetworkBanner } from "@/components/layout/network-banner";
import { Banner, Button, cx, Para, Sheet, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { longDate, time12 } from "@/lib/dates";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { closeOnBack } from "@/lib/pwa/back-guard";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { useAssets, useExperience, useStudioStatus } from "../hooks";
import { FullPage } from "../screens/received";
import type { Asset, Draft, Release, StudioDocument } from "../schemas";
import { aheadOfSchedule } from "../screens/lines";
import { AddPanel, BlockPanel, ChapterPanel, DaysPanel, Outline, ScenePanel } from "./build-panels";
import { Canvas } from "./canvas";
import * as c from "./commands";
import { EditingProvider, type Editing, type Panel } from "./context";
import { IconButton, Small } from "./controls";
import { LookPanel } from "./look-panel";
import { MorePanel } from "./more-panel";
import { DetailsPanel, EventPanel, VersionsPanel } from "./plan-panels";
import { ReviewPanel } from "./review-panel";
import type { SaveState } from "./session";
import { useSession } from "./use-session";

const WIDE = "(min-width: 1024px)";
const watchWidth = (changed: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", changed);
  return () => mq.removeEventListener("change", changed);
};
const useWide = () =>
  useSyncExternalStore(
    watchWidth,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

/** Two chapters on one day are told apart by their times. */
const stripName = (r: Release, all: Release[]) =>
  r.label ||
  (all.some((x) => x.id !== r.id && !x.label && x.local_date === r.local_date)
    ? `${longDate(r.local_date)}, ${time12(r.local_time)}`
    : longDate(r.local_date));

/** `review` opens it on the page that says how things stand. */
export function EditorScreen({ id, review }: { id: string; review?: boolean }) {
  const draft = useExperience(id, true);
  const assets = useAssets(id);
  const status = useStudioStatus();
  const { bar } = useGoBack(routes.studio);
  // An older copy would be refused on the first save, so wait for the latest
  // unless there's no reaching it.
  const settled = draft.isFetchedAfterMount || draft.fetchStatus === "paused";
  const waiting = (
    <FullPage bar={bar}>
      <Skeleton lines={5} />
    </FullPage>
  );
  return (
    <QueryState
      queries={[draft, assets, status]}
      loading={waiting}
      frame={(notice) => <FullPage bar={bar}>{notice}</FullPage>}
    >
      {(d, photos, s) =>
        !s.editing ? (
          <FullPage bar={bar}>
            <h1 className="m-0 font-text text-title font-[500]">Changes are paused</h1>
            <Para>
              Studio isn’t taking changes just now. Anything you scheduled will still open on time.
            </Para>
          </FullPage>
        ) : settled ? (
          <Editor draft={d} assets={photos} photos={s.photos} review={review} />
        ) : (
          waiting
        )
      }
    </QueryState>
  );
}

export const SAVING: Record<SaveState, string> = {
  saved: "Saved",
  waiting: "Saving",
  saving: "Saving",
  offline: "Not saved yet",
  failed: "Not saved yet",
  conflict: "Changed elsewhere",
};

/** Panels that change what the canvas shows leave room to see it; the rest take a phone's whole screen. */
const BESIDE: Panel["on"][] = ["block", "scene", "chapter", "look", "outline"];

/** Whether what a panel is about is still there: undo can take it away. */
function stillThere(p: Panel | null, d: StudioDocument): boolean {
  if (!p) return false;
  if (p.on === "block") return d.blocks.some((b) => b.id === p.id);
  if (p.on === "chapter") return d.releases.some((r) => r.id === p.id);
  if (p.on === "scene")
    return d.releases.some((r) => r.id === p.release && r.scenes?.some((s) => s.id === p.id));
  return true;
}

function Editor({
  draft,
  assets,
  photos,
  review,
}: {
  draft: Draft;
  assets: Asset[];
  photos: boolean;
  review?: boolean;
}) {
  const router = useRouter();
  const wide = useWide();
  const { goBack } = useGoBack(routes.studio);
  const partner = useCouple().data?.partner?.display_name ?? "Your partner";
  const { session, snap, opened, stuck } = useSession(draft);
  const doc = snap.document;

  const [picked, setChapter] = useState<string | null>(null);
  const [asked, setPanel] = useState<Panel | null>(review ? { on: "review" } : null);
  const [leaving, setLeaving] = useState(false);
  const [phone, setPhone] = useState(true);
  const chapters = c.inOrder(doc.releases);
  const chapter =
    chapters.find((r) => r.id === picked)?.id ??
    (chapters.find((r) => !opened.has(r.id)) ?? chapters[0])?.id ??
    null;
  const panel = stillThere(asked, doc) ? asked : null;

  useAskBeforeBack(stuck, () => setLeaving(true));

  // On a phone an open panel takes the strip's place.
  const covering = panel !== null && !wide;
  // The chapter on the canvas, in sight in the strip above it.
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector("[aria-current=true]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [chapter, covering]);

  // --- the panel ---

  const side = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const show = (next: Panel | null) => {
    if (next && !panel) opener.current = document.activeElement as HTMLElement | null;
    setPanel(next);
    if (!next) opener.current?.focus({ preventScroll: true });
  };
  const at = panel && `${panel.on}:${"id" in panel ? panel.id : ""}`;
  useEffect(() => {
    if (at) side.current?.focus({ preventScroll: true });
  }, [at]);

  const filling = panel !== null && !BESIDE.includes(panel.on);
  useEffect(() => (covering ? closeOnBack(() => setPanel(null)) : undefined), [covering]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") return setPanel(null);
      const typing = (e.target as HTMLElement).closest("input, textarea, select, [role=dialog]");
      if (typing || !(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) session.redo();
      else session.undo();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [session]);

  const editing: Editing = {
    session,
    snap,
    doc,
    run: (change, typing) => session.run(change, typing),
    assets,
    photos,
    opened,
    partner,
    chapter,
    setChapter,
    show,
    add: (kind, release, scene) => {
      const block = c.newBlock(doc.theme.template_id, kind);
      const into = release || crypto.randomUUID();
      session.run((d) => {
        const ready = d.releases.some((r) => r.id === into)
          ? d
          : c.addRelease(d, { date: d.event_date, time: d.final_local_time }, into);
        return c.insertBlock(ready, into, block, scene);
      });
      setChapter(into);
      setPanel({ on: "block", id: block.id });
    },
  };

  const leave = async () => {
    if (await session.flush()) goBack();
    else setLeaving(true);
  };
  const preview = async () => {
    if (await session.flush())
      router.push(routes.studioPreview(draft.id, { chapter: chapter ?? undefined }));
    else notify("Your last changes haven’t saved, so the preview can’t show them yet.");
  };
  const openChapter = chapters.find((r) => r.id === chapter);
  const addHere = () => {
    if (openChapter && !opened.has(openChapter.id)) show({ on: "add", release: openChapter.id });
    else if (openChapter) show({ on: "days" });
    else show({ on: "add", release: "" });
  };

  return (
    <EditingProvider value={editing}>
      <div className="flex h-dvh flex-col bg-bg" style={{ paddingTop: "var(--safe-top)" }}>
        <header className="flex shrink-0 items-center gap-0.5 border-b border-line px-1.5">
          <IconButton icon="left" label="Back to Studio" onClick={() => void leave()} />
          <button
            type="button"
            onClick={() => show({ on: "details" })}
            className="press flex min-h-14 min-w-0 grow flex-col justify-center text-left"
          >
            <h1 className="m-0 w-full truncate text-[16px] font-semibold">
              {doc.title || "Untitled"}
            </h1>
            <span
              role="status"
              className={cx("text-[13px] font-medium", stuck ? "text-red" : "text-stone")}
            >
              {snap.save === "saved" && aheadOfSchedule(draft, Date.parse(draft.server_now))
                ? "Saved, but not scheduled yet"
                : SAVING[snap.save]}
            </span>
          </button>
          {wide && (
            <Small icon="phone" onClick={() => setPhone(!phone)}>
              {phone ? "See full width" : "See phone size"}
            </Small>
          )}
          <IconButton icon="undo" label="Undo" disabled={!snap.canUndo} onClick={session.undo} />
          <IconButton icon="redo" label="Redo" disabled={!snap.canRedo} onClick={session.redo} />
          <IconButton icon="more" label="More" onClick={() => show({ on: "more" })} />
        </header>
        <Trouble session={session} snap={snap} />

        <div className="flex min-h-0 grow flex-col lg:flex-row">
          <div className={cx("flex min-h-0 min-w-0 flex-1 flex-col", filling && "max-lg:hidden")}>
            {!covering && chapters.length > 0 && (
              <nav
                ref={strip}
                aria-label="Chapters"
                className="flex shrink-0 gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none]"
              >
                {chapters.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-current={r.id === chapter}
                    onClick={() => setChapter(r.id)}
                    className={cx(
                      "press flex h-11 max-w-[200px] shrink-0 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold",
                      r.id === chapter ? "bg-plum text-surface" : "bg-surface text-ink",
                    )}
                  >
                    {opened.has(r.id) && <Icon name="lock" size={15} />}
                    <span className="truncate">{stripName(r, chapters)}</span>
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Add a chapter"
                  onClick={() => show({ on: "days" })}
                  className="press flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-plum"
                >
                  <Icon name="plus" size={18} />
                </button>
              </nav>
            )}
            <main className="flex min-h-0 flex-1 flex-col" aria-label="What you are making">
              <Canvas
                key={chapter}
                phone={phone}
                selected={panel?.on === "block" ? panel.id : undefined}
              />
            </main>
            {!covering && (
              <nav
                aria-label="Editor"
                className="grid shrink-0 grid-cols-5 border-t border-line bg-surface"
                style={{ paddingBottom: "var(--safe-bottom)" }}
              >
                <Tool icon="plus" onClick={addHere}>
                  Add
                </Tool>
                <Tool icon="grip" onClick={() => show({ on: "outline" })}>
                  Outline
                </Tool>
                <Tool icon="sliders" onClick={() => show({ on: "look" })}>
                  Design
                </Tool>
                <Tool icon="image" onClick={() => void preview()}>
                  Preview
                </Tool>
                <Tool icon="check" strong onClick={() => show({ on: "review" })}>
                  Review
                </Tool>
              </nav>
            )}
          </div>
          {(panel || wide) && (
            <aside
              ref={side}
              key={at ?? "outline"}
              tabIndex={-1}
              aria-label="Editing panel"
              className={cx(
                "flex min-h-0 shrink-0 flex-col bg-bg outline-none lg:w-[392px] lg:border-l lg:border-line",
                filling
                  ? "max-lg:flex-1"
                  : "max-lg:h-[54dvh] max-lg:max-h-[calc(100dvh-var(--kb,0px)-var(--kb-top,0px)-120px)] max-lg:rounded-t-sheet max-lg:shadow-nav",
              )}
              style={{ marginBottom: "var(--kb, 0px)" }}
            >
              <PanelBody panel={panel} />
            </aside>
          )}
        </div>
      </div>
      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave without saving?"
        labelledBy="studio-leave"
      >
        <Para>Your last changes haven’t reached Amorae, and they aren’t kept on this device.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={() => setLeaving(false)}>Keep editing</Button>
          <Button
            variant="text"
            onClick={() => {
              session.stop();
              goBack();
            }}
          >
            Leave
          </Button>
        </div>
      </Sheet>
    </EditingProvider>
  );
}

/** Why something isn't saved, and what can be done about it. */
export function Trouble({ session, snap }: Pick<Editing, "session" | "snap">) {
  if (snap.save === "offline")
    return (
      <Banner tone="amber" icon="offline">
        You’re offline. Your changes are only on this screen, so keep it open until you’re back.
      </Banner>
    );
  if (snap.save === "failed")
    return (
      <div className="flex flex-wrap items-center gap-3 bg-amber-tint px-5 py-2.5 text-support text-amber">
        <span className="grow basis-48">{snap.problem}</span>
        <Small onClick={session.retry}>Try again</Small>
      </div>
    );
  if (snap.save === "conflict")
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 bg-amber-tint px-5 py-2.5 text-support text-amber"
      >
        <span className="grow basis-60">
          This was changed in another window while you were editing. Which should stay?
        </span>
        <span className="flex flex-wrap gap-2">
          <Small onClick={() => session.choose("mine")}>Keep this one</Small>
          <Small onClick={() => session.choose("theirs")}>Use the other</Small>
        </span>
      </div>
    );
  return <NetworkBanner />;
}

function PanelBody({ panel }: { panel: Panel | null }) {
  switch (panel?.on) {
    case "block":
      return <BlockPanel id={panel.id} />;
    case "add":
      return <AddPanel release={panel.release} scene={panel.scene} />;
    case "chapter":
      return <ChapterPanel id={panel.id} />;
    case "scene":
      return <ScenePanel release={panel.release} id={panel.id} />;
    case "days":
      return <DaysPanel />;
    case "look":
      return <LookPanel />;
    case "details":
      return <DetailsPanel />;
    case "event":
      return <EventPanel />;
    case "versions":
      return <VersionsPanel />;
    case "review":
      return <ReviewPanel />;
    case "more":
      return <MorePanel />;
    case "outline":
      return <Outline />;
    default:
      return <Outline resting />;
  }
}

function Tool({
  icon,
  strong,
  onClick,
  children,
}: {
  icon: IconName;
  strong?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "press flex h-[60px] flex-col items-center justify-center gap-1 text-[13px] font-semibold",
        strong ? "text-plum" : "text-ink",
      )}
    >
      <Icon name={icon} size={22} />
      {children}
    </button>
  );
}

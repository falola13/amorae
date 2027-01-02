"use client";

import { useId, useState, type ReactNode } from "react";

import { Icon } from "@/components/icons";
import { Button, cx, Sheet } from "@/components/ui/kit";
import { takesColours } from "../atelier/collection";
import { chapterOf } from "../project";
import {
  ALIGNS,
  BODY_FONTS,
  DECORATIONS,
  FRAMES,
  HEADING_FONTS,
  INTENSITIES,
  limits,
  MOTIONS,
  palettes,
  SCALES,
  SPACINGS,
  WIDTHS,
  type Colors,
} from "../registry";
import { faintInks, lookOf, readable, type Look } from "../renderer/look";
import { blocksOf, SceneView } from "../renderer/scene";
import { chapterScope } from "../renderer/stage";
import s from "../renderer/studio.module.css";
import { LookBox, ScopeProvider } from "../renderer/view";
import type { Appearance, Asset, StudioDocument, Theme } from "../schemas";
import { Group, Note, Pick, Small } from "./controls";
import { inOrder } from "./commands";
import {
  ALIGN_NAMES,
  DECORATION_NAMES,
  FONT_NAMES,
  FRAME_NAMES,
  INTENSITY_NAMES,
  MOTION_NAMES,
  optionsOf,
  SCALE_NAMES,
  SPACING_NAMES,
  WIDTH_NAMES,
} from "./words";

/** A look in two lines of its own type on its own paper. */
export function Sample({ look, title, line }: { look: Look; title: string; line?: string }) {
  return (
    <LookBox look={look} still className="h-full overflow-hidden">
      <div className={s.scene} data-decoration={look.decoration}>
        <p className={cx(s.head, "text-[26px]")}>{title}</p>
        {line && <p className="mt-2 text-[14px] leading-snug">{line}</p>}
      </div>
    </LookBox>
  );
}

const MINI = 390;
const SHRINK = 0.38;

/** A chapter's first scene as they'll see it on a phone, made small. */
function Mini({
  doc,
  release,
  assets,
}: {
  doc: StudioDocument;
  release?: string;
  assets: Asset[];
}) {
  const r =
    doc.releases.find((x) => x.id === release && x.block_ids.length > 0) ??
    inOrder(doc.releases).find((x) => x.block_ids.length > 0);
  const chapter = r && chapterOf(doc, r, assets);
  const scene = chapter?.scenes.find((x) => x.block_ids.length > 0);
  return (
    <div
      inert
      aria-hidden="true"
      className="relative w-full overflow-hidden rounded-[14px] ring-1 ring-inset ring-line"
      style={{ height: 300 }}
    >
      {chapter && scene ? (
        <div
          className="absolute left-1/2 top-0 origin-top"
          style={{ width: MINI, minHeight: 300 / SHRINK, translate: "-50%", scale: SHRINK }}
        >
          <ScopeProvider value={chapterScope(chapter, { still: true, now: 0 })}>
            <SceneView
              scene={scene}
              blocks={blocksOf(scene, chapter.blocks)}
              className="grid min-h-[790px]"
            />
          </ScopeProvider>
        </div>
      ) : (
        <Sample look={lookOf(doc.theme)} title="Your title" line="Your words, set like this." />
      )}
    </div>
  );
}

/** Before and after, side by side, before anything they chose is changed. */
export function Compare({
  title,
  before,
  after,
  release,
  assets,
  action,
  note,
  onApply,
  onClose,
}: {
  title: string;
  before: StudioDocument;
  after: StudioDocument;
  release?: string;
  assets: Asset[];
  action: string;
  note: ReactNode;
  onApply: () => void;
  onClose: () => void;
}) {
  const id = useId();
  return (
    <Sheet open title={title} onClose={onClose} labelledBy={id}>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["Now", before],
            ["After", after],
          ] as const
        ).map(([label, doc]) => (
          <figure key={label} className="m-0 flex min-w-0 flex-col gap-2">
            <figcaption className="text-support font-semibold text-stone">{label}</figcaption>
            <Mini doc={doc} release={release} assets={assets} />
          </figure>
        ))}
      </div>
      <Note>{note}</Note>
      <div className="flex flex-col gap-1">
        <Button onClick={onApply}>{action}</Button>
        <Button variant="text" onClick={onClose}>
          Keep it as it is
        </Button>
      </div>
    </Sheet>
  );
}

export function Palettes({
  value,
  onPick,
}: {
  /** The one in use, when it is one of ours. */
  value?: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Colours">
      {palettes.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={value === p.id}
          onClick={() => onPick(p.id)}
          className="press flex flex-col gap-1.5 text-left"
        >
          <span
            className={cx(
              "flex h-14 w-full items-center justify-between rounded-[12px] px-3 ring-inset",
              value === p.id ? "ring-[3px] ring-plum" : "ring-1 ring-edge/40",
            )}
            style={{ background: p.colors.paper, color: p.colors.ink }}
          >
            <span className="font-text text-[20px]">Aa</span>
            <span className="h-6 w-2 rounded-full" style={{ background: p.colors.accent }} />
          </span>
          <span className="text-[13px] font-medium leading-tight">{p.title}</span>
        </button>
      ))}
    </div>
  );
}

const INKS: [keyof Colors, string][] = [
  ["paper", "Background"],
  ["ink", "Words"],
  ["muted", "Small words"],
  ["accent", "Buttons and lines"],
];

/** Four colours of their own, and an honest word when two can't be read together. */
export function OwnColors({
  value,
  onChange,
}: {
  value: Colors;
  onChange: (c: Colors, typing?: string) => void;
}) {
  const faint = faintInks(value);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {INKS.map(([key, name]) => (
          <label key={key} className="flex min-h-11 items-center gap-2.5 text-[15px] font-medium">
            <input
              type="color"
              value={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.value }, `color:${key}`)}
              className="size-10 shrink-0 cursor-pointer rounded-full border border-edge bg-surface p-1"
            />
            {name}
          </label>
        ))}
      </div>
      {faint.length > 0 && (
        <Note tone="amber">
          <span className="font-semibold">
            {INKS.filter(([k]) => faint.includes(k as (typeof faint)[number]))
              .map(([, n]) => n)
              .join(" and ")}{" "}
            would be hard to read on that background, so a stronger colour is shown instead.
          </span>
          <span>
            <Small icon="check" onClick={() => onChange(readable(value))}>
              Use the readable colours
            </Small>
          </span>
        </Note>
      )}
    </div>
  );
}

const PACE = [
  { value: "", label: "Auto" },
  { value: "200", label: "Quick" },
  { value: "500", label: "Unhurried" },
  { value: "900", label: "Slow" },
  { value: String(limits.motion_ms), label: "Very slow" },
];
const WAIT = [
  { value: "", label: "Auto" },
  { value: "300", label: "A moment" },
  { value: "700", label: "A breath" },
  { value: String(limits.motion_ms), label: "A long breath" },
];
const withOwn = (list: { value: string; label: string }[], v?: number) =>
  v === undefined || list.some((x) => x.value === String(v))
    ? list
    : [...list, { value: String(v), label: `${v / 1000} seconds` }];

/**
 * Everything one scope can change about how it looks. `inherited` is what it
 * would look like without these, so "the same as" can say what that is.
 */
export function LookControls({
  value: a = {},
  inherited,
  parent,
  onChange,
  theme,
}: {
  value?: Appearance;
  inherited: Look;
  /** What an unset field follows, e.g. "the design". */
  parent: string;
  onChange: (change: Partial<Appearance>, typing?: string) => void;
  /** The whole design's own: fonts and motion are always set there. */
  theme?: { intensity: Theme["intensity"]; onIntensity: (v: Theme["intensity"]) => void };
}) {
  const [own, setOwn] = useState(a.colors !== undefined);
  const colors = a.colors ?? palettes.find((p) => p.id === a.palette_id)?.colors;

  const row = <K extends keyof Appearance, T extends string>(
    label: string,
    key: K,
    ids: readonly T[],
    names: Record<string, string>,
    now: T,
  ) => (
    <Pick<T | "">
      label={label}
      value={(a[key] as T | undefined) ?? ""}
      options={[{ value: "", label: `Auto (${names[now]})` }, ...optionsOf(ids, names)]}
      onChange={(v) => onChange({ [key]: v || undefined })}
    />
  );

  const atelier = inherited.atelier;
  return (
    <div className="flex flex-col gap-7">
      {atelier && (
        <Note>
          {takesColours(atelier)
            ? "Colours, lettering and size change every page. Space, width and decoration only show on pages you add."
            : "The artwork keeps its own colours. Lettering and size still change it. Everything else here shows on the other pages you add."}
        </Note>
      )}
      {!theme && (
        <Group title="Colours">
          <Palettes
            value={a.colors ? undefined : a.palette_id}
            onPick={(palette_id) => onChange({ palette_id })}
          />
          <OwnColorsToggle open={own} onToggle={() => setOwn(!own)}>
            <OwnColors
              value={colors ?? inherited.colors}
              onChange={(c, t) => onChange({ colors: c }, t)}
            />
          </OwnColorsToggle>
          {(a.palette_id || a.colors) && (
            <div>
              <Small
                icon="undo"
                onClick={() => onChange({ palette_id: undefined, colors: undefined })}
              >
                Same colours as {parent}
              </Small>
            </div>
          )}
        </Group>
      )}
      <Group title="Type">
        {!theme && (
          <>
            {row("Titles", "heading_font", HEADING_FONTS, FONT_NAMES, inherited.heading)}
            {row("Reading", "body_font", BODY_FONTS, FONT_NAMES, inherited.body)}
          </>
        )}
        {row("Size", "scale", SCALES, SCALE_NAMES, inherited.scale)}
        {row("Lined up", "align", ALIGNS, ALIGN_NAMES, inherited.align)}
      </Group>
      <Group title="Space and frames">
        {row("Space", "spacing", SPACINGS, SPACING_NAMES, inherited.spacing)}
        {row("Width", "width", WIDTHS, WIDTH_NAMES, inherited.width)}
        {row("Photo frame", "frame", FRAMES, FRAME_NAMES, inherited.frame)}
        {row("Decoration", "decoration_id", DECORATIONS, DECORATION_NAMES, inherited.decoration)}
      </Group>
      <Group title="Movement">
        {!theme && row("Arrives by", "motion", MOTIONS, MOTION_NAMES, inherited.motion)}
        {theme && (
          <Pick
            label="How much"
            value={theme.intensity}
            options={optionsOf(INTENSITIES, INTENSITY_NAMES)}
            onChange={theme.onIntensity}
          />
        )}
        <Pick
          label="Pace"
          value={a.duration_ms === undefined ? "" : String(a.duration_ms)}
          options={withOwn(PACE, a.duration_ms)}
          onChange={(v) => onChange({ duration_ms: v ? Number(v) : undefined })}
        />
        <Pick
          label="Pause before"
          value={a.delay_ms === undefined ? "" : String(a.delay_ms)}
          options={withOwn(WAIT, a.delay_ms)}
          onChange={(v) => onChange({ delay_ms: v ? Number(v) : undefined })}
        />
        <Note>
          Anyone who has asked their phone for less movement sees everything still, whatever you
          choose.
        </Note>
      </Group>
    </div>
  );
}

export function OwnColorsToggle({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-11 items-center gap-2 self-start text-[15px] font-semibold text-plum"
      >
        <Icon name={open ? "down" : "right"} size={16} />
        Choose your own colours
      </button>
      {open && children}
    </div>
  );
}

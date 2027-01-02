"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type PointerEvent } from "react";

import { Icon } from "@/components/icons";
import { Button, cx, Para, Segmented, Sheet } from "@/components/ui/kit";
import type { PictureAsk } from "@/features/assist/api";
import { useAssist } from "@/features/assist/hooks";
import { MakePicture } from "@/features/assist/make-picture";
import { readableMessage } from "@/lib/query/client";
import { useOnline } from "@/lib/query/offline";
import { notify } from "@/lib/store/toast";
import { atelierKey, LAST_PICTURE, OWN_PICTURE } from "../atelier/collection";
import { photosOf, type PhotoRef } from "../blocks/content";
import { useRemoveAsset } from "../hooks";
import { addPhoto, PhotoProblem, rememberAsset } from "../media/upload";
import { limits } from "../registry";
import type { Asset, Theme } from "../schemas";
import { useEditing } from "./context";
import { Area, Arrows, IconButton, Line, Note, Small } from "./controls";

export const newPhoto = (asset_id: string, alt = ""): PhotoRef => ({ asset_id, alt });

const MOST_ZOOM = 3;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 1000) / 1000;

/** The part of the photo that shows at a zoom, around the point that matters. */
export function cropAt(focal: { x: number; y: number }, zoom: number): PhotoRef["crop"] {
  if (zoom <= 1.01) return undefined;
  const size = round(1 / zoom);
  const from = (f: number) => round(clamp(f - size / 2, 0, 1 - size));
  return { x: from(focal.x), y: from(focal.y), width: size, height: size };
}

function Thumb({ id, className }: { id: string; className?: string }) {
  const asset = useEditing().assets.find((a) => a.id === id);
  return asset?.url ? (
    // Not next/image: its optimiser would keep a private photograph.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${asset.url}?w=480`}
      alt=""
      draggable={false}
      className={cx("block size-full object-cover", className)}
    />
  ) : (
    <span className="flex size-full items-center justify-center bg-photo text-stone">
      <Icon name="image" size={22} />
    </span>
  );
}

/** What a photo on the front, or the last page, is put in place of, said before it happens. */
export function InPlaceOf({ theme, has, last }: { theme: Theme; has: boolean; last?: boolean }) {
  const key = atelierKey(theme.template_id, theme.template_version);
  const own = key && (last ? LAST_PICTURE : OWN_PICTURE)[key];
  if (!own) return null;
  return (
    <Note>
      {has
        ? `Your photo is showing in place of ${own}. Take it off to go back.`
        : `A photo or image here takes the place of ${own}. Take it off any time to go back.`}
    </Note>
  );
}

/** The photographs already here, and a way to bring in more. */
export function PhotoSheet({
  onPick,
  onClose,
  many,
  start = "choose",
  toFront,
  idea,
}: {
  /** `alt` only for a picture made from words, which already say what it is. */
  onPick: (ids: string[], alt?: string, words?: string) => void;
  onClose: () => void;
  /** How many more will fit; one when it isn't a set. */
  many: number;
  /** Straight to making a picture from words. */
  start?: "choose" | "make";
  /** It is for the front page, which can take words they asked the picture for. */
  toFront?: boolean;
  /** What to draw, when that has been thought of already. */
  idea?: PictureAsk;
}) {
  const { snap, assets, doc, partner } = useEditing();
  const qc = useQueryClient();
  const online = useOnline();
  const remove = useRemoveAsset();
  const file = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<{ done: number; of: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [making, setMaking] = useState(start === "make");
  const canMake = useAssist().data?.pictures ?? false;
  const titleId = useId();
  const front = doc.blocks.some((b) => b.kind === "hero" && b.props.photo);
  const ready = assets.filter((a) => a.state === "ready");
  const used = new Set(doc.blocks.flatMap((b) => photosOf(b).map((p) => p.asset_id)));

  const send = async (files: File[], alt?: string, words?: string) => {
    const made: Asset[] = [];
    let wrong = files.length > many ? "That’s as many as fit here." : "";
    setProblem(null);
    for (const [i, f] of files.slice(0, many).entries()) {
      setSending({ done: i, of: Math.min(files.length, many) });
      try {
        const asset = await addPhoto(snap.draft.id, f);
        rememberAsset(qc, snap.draft.id, asset);
        made.push(asset);
      } catch (e) {
        wrong = e instanceof PhotoProblem ? e.message : readableMessage(e);
        // One bad photo doesn't hold up the rest; anything else would stop them all.
        if (!(e instanceof PhotoProblem)) break;
      }
    }
    setSending(null);
    if (made.length === 0) return setProblem(wrong);
    // Whatever arrived is used, which closes this, so the rest is said outside it.
    if (made.length < files.length) notify(`Added ${made.length} of ${files.length}. ${wrong}`);
    onPick(
      made.map((a) => a.id),
      alt,
      words,
    );
  };

  if (making)
    return (
      <Sheet open title="Create an image" onClose={onClose} labelledBy={titleId}>
        {toFront && <InPlaceOf theme={doc.theme} has={front} />}
        <MakePicture
          busy={sending !== null}
          toFront={toFront}
          idea={idea}
          onBack={() => (start === "make" ? onClose() : setMaking(false))}
          onUse={(file, alt, words) => void send([file], alt, words)}
        />
        {problem && (
          <p role="alert" className="m-0 text-support text-red">
            {problem}
          </p>
        )}
      </Sheet>
    );
  return (
    <Sheet
      open
      title={many > 1 ? "Add photos" : "Choose a photo"}
      onClose={onClose}
      labelledBy={titleId}
    >
      {toFront && <InPlaceOf theme={doc.theme} has={front} />}
      <input
        ref={file}
        type="file"
        accept="image/*"
        multiple={many > 1}
        className="sr-only"
        aria-label="Photo from this device"
        tabIndex={-1}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void send(files);
        }}
      />
      <Button
        icon="image"
        loading={sending !== null}
        disabled={!online}
        onClick={() => file.current?.click()}
      >
        {sending
          ? sending.of > 1
            ? `Adding ${sending.done + 1} of ${sending.of}`
            : "Adding it"
          : online
            ? "From this device"
            : "Photos need a connection"}
      </Button>
      {canMake && (
        <Button
          variant="secondary"
          disabled={!online || sending !== null}
          onClick={() => setMaking(true)}
        >
          Create an image
        </Button>
      )}
      {problem && (
        <p role="alert" className="m-0 text-support text-red">
          {problem}
        </p>
      )}
      {ready.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 pb-4">
          {ready.map((a, i) => (
            <div key={a.id} className="relative">
              <button
                type="button"
                disabled={sending !== null}
                aria-label={`Use photo ${i + 1}`}
                onClick={() => onPick([a.id])}
                className="press block aspect-square w-full overflow-hidden rounded-[12px]"
              >
                <Thumb id={a.id} />
              </button>
              {!used.has(a.id) && (
                <button
                  type="button"
                  aria-label={`Delete photo ${i + 1}`}
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(
                      { id: snap.draft.id, asset: a.id },
                      { onError: (e) => notify(readableMessage(e)) },
                    )
                  }
                  className="press absolute -right-1 -top-1 flex size-11 items-start justify-end p-1.5"
                >
                  <span className="flex size-7 items-center justify-center rounded-full bg-surface text-ink shadow-lift">
                    <Icon name="trash" size={15} />
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Para size="support" className="pb-4">
          Photos you add stay private. {partner} only ever sees the ones in a chapter that has
          opened.
        </Para>
      )}
    </Sheet>
  );
}

/** One photograph: which, what it says, and how it sits. */
function PhotoEditor({
  value,
  onChange,
  at,
}: {
  value: PhotoRef;
  onChange: (p: PhotoRef, typing?: string) => void;
  at: string;
}) {
  const { assets } = useEditing();
  const asset = assets.find((a) => a.id === value.asset_id);
  const focal = value.focal ?? { x: 0.5, y: 0.5 };
  const zoom = value.crop ? 1 / value.crop.width : 1;
  const whole = value.fit === "contain";
  const zoomId = useId();

  const move = (x: number, y: number) => {
    const next = { x: round(clamp(x, 0, 1)), y: round(clamp(y, 0, 1)) };
    onChange({ ...value, focal: next, crop: cropAt(next, zoom) }, `${at}:focal`);
  };
  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    move((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  };

  return (
    <div className="flex flex-col gap-4">
      {asset?.url && !whole && (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-support text-stone">
            Tap the part that matters most. It stays in view at every size.
          </p>
          <div
            role="slider"
            tabIndex={0}
            aria-label="What the photo is centred on. Use the arrow keys."
            aria-valuetext={`${Math.round(focal.x * 100)}% across, ${Math.round(focal.y * 100)}% down`}
            aria-valuenow={Math.round(focal.x * 100)}
            onPointerDown={point}
            onPointerMove={(e) => e.buttons === 1 && point(e)}
            onKeyDown={(e) => {
              const by = {
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
                ArrowUp: [0, -1],
                ArrowDown: [0, 1],
              }[e.key];
              if (!by) return;
              e.preventDefault();
              move(focal.x + by[0] * 0.05, focal.y + by[1] * 0.05);
            }}
            className="relative mx-auto max-h-64 w-fit cursor-crosshair touch-none overflow-hidden rounded-[12px]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${asset.url}?w=480`} alt="" draggable={false} className="block max-h-64" />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1.5px_#1a1614]"
              style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }}
            />
          </div>
        </div>
      )}
      <Segmented
        label="How it fits"
        value={whole ? "contain" : "cover"}
        options={[
          { value: "cover", label: "Fill the space" },
          { value: "contain", label: "Show all of it" },
        ]}
        onChange={(fit) =>
          onChange({
            ...value,
            fit: fit === "contain" ? "contain" : undefined,
            crop: fit === "contain" ? undefined : value.crop,
          })
        }
      />
      {!whole && (
        <div className="flex items-center gap-4">
          <label htmlFor={zoomId} className="text-[15px] font-medium">
            Zoom
          </label>
          <input
            id={zoomId}
            type="range"
            min={1}
            max={MOST_ZOOM}
            step={0.1}
            value={zoom}
            onChange={(e) =>
              onChange({ ...value, crop: cropAt(focal, Number(e.target.value)) }, `${at}:zoom`)
            }
            className="h-11 grow accent-plum"
          />
        </div>
      )}
      <Line
        label="Caption"
        placeholder="Optional"
        value={value.caption ?? ""}
        max={limits.caption}
        onChange={(caption) =>
          onChange({ ...value, caption: caption || undefined }, `${at}:caption`)
        }
      />
      <Area
        label="What’s in the photo"
        rows={2}
        value={value.alt}
        max={limits.caption}
        hint="Read aloud by a screen reader, and shown if the photo can’t load."
        onChange={(alt) => onChange({ ...value, alt }, `${at}:alt`)}
      />
    </div>
  );
}

export function PhotoField({
  value,
  onChange,
  at,
}: {
  value?: PhotoRef;
  onChange: (p: PhotoRef | undefined, typing?: string) => void;
  at: string;
}) {
  const { photos } = useEditing();
  const [choosing, setChoosing] = useState(false);
  const [open, setOpen] = useState(false);
  if (!photos && !value)
    return <p className="m-0 text-support text-stone">Photos aren’t set up here yet.</p>;
  return (
    <div className="flex flex-col gap-3">
      {value ? (
        <>
          <div className="flex items-center gap-3">
            <span className="size-16 shrink-0 overflow-hidden rounded-[12px]">
              <Thumb id={value.asset_id} />
            </span>
            <span className="flex flex-wrap gap-2">
              <Small onClick={() => setOpen(!open)}>{open ? "Close" : "Adjust"}</Small>
              <Small onClick={() => setChoosing(true)}>Change</Small>
              <IconButton
                icon="trash"
                label="Take the photo out"
                onClick={() => onChange(undefined)}
              />
            </span>
          </div>
          {open && <PhotoEditor value={value} onChange={onChange} at={at} />}
        </>
      ) : (
        <div>
          <Small icon="image" onClick={() => setChoosing(true)}>
            Add a photo
          </Small>
        </div>
      )}
      {choosing && (
        <PhotoSheet
          many={1}
          onClose={() => setChoosing(false)}
          onPick={([id], alt) => {
            setChoosing(false);
            if (id === value?.asset_id) return;
            onChange(
              value
                ? { ...newPhoto(id, alt), caption: value.caption, fit: value.fit }
                : newPhoto(id, alt),
            );
          }}
        />
      )}
    </div>
  );
}

export function PhotoList({
  value,
  onChange,
  at,
}: {
  value: PhotoRef[];
  onChange: (p: PhotoRef[], typing?: string) => void;
  at: string;
}) {
  const { photos } = useEditing();
  const [choosing, setChoosing] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const room = limits.gallery_images - value.length;
  return (
    <div className="flex flex-col gap-3">
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {value.map((p, i) => (
          <li key={`${p.asset_id}:${i}`} className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? null : i)}
                className="press flex min-h-14 min-w-0 grow items-center gap-3 text-left"
              >
                <span className="size-14 shrink-0 overflow-hidden rounded-[12px]">
                  <Thumb id={p.asset_id} />
                </span>
                <span className="min-w-0 truncate text-[15px] font-medium">
                  {p.caption || (open === i ? "Close" : "Adjust")}
                </span>
              </button>
              <Arrows
                what={`photo ${i + 1}`}
                first={i === 0}
                last={i === value.length - 1}
                onMove={(by) => {
                  const next = [...value];
                  next.splice(i + by, 0, ...next.splice(i, 1));
                  setOpen(null);
                  onChange(next);
                }}
              />
              <IconButton
                icon="trash"
                label={`Take out photo ${i + 1}`}
                onClick={() => {
                  setOpen(null);
                  onChange(value.filter((_, j) => j !== i));
                }}
              />
            </div>
            {open === i && (
              <PhotoEditor
                value={p}
                at={`${at}:${i}`}
                onChange={(next, typing) =>
                  onChange(
                    value.map((x, j) => (j === i ? next : x)),
                    typing,
                  )
                }
              />
            )}
          </li>
        ))}
      </ol>
      {photos ? (
        <div>
          <Small icon="image" disabled={room <= 0} onClick={() => setChoosing(true)}>
            {room > 0 ? "Add photos" : `That’s all ${limits.gallery_images}`}
          </Small>
        </div>
      ) : (
        <p className="m-0 text-support text-stone">Photos aren’t set up here yet.</p>
      )}
      {choosing && (
        <PhotoSheet
          many={room}
          onClose={() => setChoosing(false)}
          onPick={(ids, alt) => {
            setChoosing(false);
            onChange(
              [...value, ...ids.map((id) => newPhoto(id, alt))].slice(0, limits.gallery_images),
            );
          }}
        />
      )}
    </div>
  );
}

"use client";

import { useState, type ComponentType } from "react";

import { cx } from "@/components/ui/kit";
import { longDateYear } from "@/lib/dates";
import { Photo, useScope, Words } from "../renderer/view";
import s from "../renderer/studio.module.css";
import type { Kind, PropsOf } from "./content";
import { Turn, Unfold, type ViewProps } from "./parts";
import { Gift, Envelope, Quiz, Scratch } from "./playful";

// How each kind of block is read. The editor's canvas, the preview and the
// recipient all draw these, so what was approved is what arrives.

function Hero({ p, variant }: ViewProps<"hero">) {
  const words = (
    <div className={cx(s.heroWords, "flex flex-col gap-3")}>
      <h2 className={cx(s.head, variant === "type-first" ? s.big : s.title)}>
        <Words>{p.title}</Words>
      </h2>
      {p.subtitle && <p className={s.note}>{p.subtitle}</p>}
    </div>
  );
  if (!p.photo) return words;
  if (variant === "type-first")
    return (
      <div className="flex flex-col gap-8">
        {words}
        <Photo photo={p.photo} />
      </div>
    );
  if (variant === "split")
    return (
      <div className="grid items-center gap-6 @2xl:grid-cols-2">
        <Photo photo={p.photo} ratio={4 / 5} />
        {words}
      </div>
    );
  return (
    <div className="flex flex-col gap-6">
      <Photo photo={p.photo} ratio={1} className="mx-auto w-full max-w-[min(720px,58svh)]" />
      {words}
    </div>
  );
}

function Letter({ p, variant }: ViewProps<"letter">) {
  const body = (
    <>
      {p.heading && <h2 className={cx(s.head, s.heading, "mb-5")}>{p.heading}</h2>}
      <div className={s.prose}>
        {p.paragraphs
          .filter((x) => x.trim() !== "")
          .map((x, i) => (
            <p key={i}>
              <Words>{x}</Words>
            </p>
          ))}
      </div>
    </>
  );
  if (variant === "envelope")
    return (
      <Unfold label={p.heading || "A letter for you"} action="Open the letter">
        <div className={s.sheet}>{body}</div>
      </Unfold>
    );
  return variant === "paper" ? <div className={s.sheet}>{body}</div> : <div>{body}</div>;
}

function Gallery({ p, variant }: ViewProps<"gallery">) {
  if (p.photos.length === 0) return null;
  if (variant === "single" || p.photos.length === 1)
    return (
      <div className="flex flex-col gap-8">
        {p.photos.map((x) => (
          <Photo key={x.asset_id} photo={x} />
        ))}
      </div>
    );
  if (variant === "film-strip")
    return (
      <div className={s.strip} tabIndex={0} role="group" aria-label="Photos, scroll sideways">
        {p.photos.map((x) => (
          <Photo key={x.asset_id} photo={x} ratio={3 / 2} />
        ))}
      </div>
    );
  if (variant === "carousel" || variant === "stack")
    return <OneAtATime photos={p.photos} piled={variant === "stack"} />;
  return (
    <div className="grid grid-cols-2 gap-3 @xl:grid-cols-3">
      {p.photos.map((x) => (
        <Photo key={x.asset_id} photo={x} ratio={4 / 5} />
      ))}
    </div>
  );
}

function OneAtATime({ photos, piled }: { photos: PropsOf<"gallery">["photos"]; piled: boolean }) {
  const [at, setAt] = useState(0);
  const now = Math.min(at, photos.length - 1);
  const shown = photos[now];
  return (
    <div className="flex flex-col gap-4">
      {piled ? (
        <div className={cx(s.pile, "px-5 py-3")}>
          {photos.slice(now, now + 3).map((x, i) => (
            <div
              key={x.asset_id}
              style={{ transform: `rotate(${[0, 3, -3][i]}deg)`, zIndex: 3 - i }}
              aria-hidden={i > 0}
            >
              <Photo photo={i > 0 ? { ...x, caption: undefined } : x} ratio={4 / 5} />
            </div>
          ))}
        </div>
      ) : (
        <Photo key={shown.asset_id} photo={shown} ratio={4 / 5} />
      )}
      <Turn at={now} of={photos.length} what="photo" onGo={setAt} />
    </div>
  );
}

/** Days, hours, minutes and seconds left. Never below nothing. */
export function timeLeft(ms: number) {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  return [
    ["days", Math.floor(secs / 86_400)],
    ["hours", Math.floor(secs / 3600) % 24],
    ["minutes", Math.floor(secs / 60) % 60],
    ["seconds", secs % 60],
  ] as const;
}

export function Clock({ big = false }: { big?: boolean }) {
  const { endsAt, now } = useScope();
  if (endsAt === undefined) return null;
  const left = timeLeft(endsAt - now);
  const words = left
    .slice(0, 3)
    .map(([unit, n]) => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`)
    .join(", ");
  return (
    <div role="timer" aria-label={words}>
      <div className="grid grid-cols-4 gap-2 text-center" aria-hidden>
        {left.map(([unit, n]) => (
          <div key={unit}>
            <p className={cx(s.head, big ? s.title : s.heading)}>{n}</p>
            <p className={s.note}>{n === 1 ? unit.slice(0, -1) : unit}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function CountdownBlock({ p, variant }: ViewProps<"countdown">) {
  return (
    <div className="flex flex-col gap-4">
      {p.label && <p className={variant === "editorial" ? s.quote : s.note}>{p.label}</p>}
      <Clock big={variant === "editorial"} />
    </div>
  );
}

function Memory({ p, variant }: ViewProps<"memory">) {
  const words = (
    <div className="flex flex-col gap-3">
      {p.title && <h2 className={cx(s.head, s.heading)}>{p.title}</h2>}
      {p.body && <p className={s.prose}>{p.body}</p>}
    </div>
  );
  return (
    <div className={cx("flex flex-col gap-5", variant === "photo-card" && s.sheet)}>
      {p.photo && <Photo photo={p.photo} />}
      {words}
    </div>
  );
}

function Reasons({ p, variant }: ViewProps<"reasons">) {
  const [at, setAt] = useState(0);
  const items = p.items.filter((x) => x.trim() !== "");
  if (items.length === 0) return null;
  if (variant === "list")
    return (
      <ol className="flex flex-col">
        {items.map((x, i) => (
          <li key={i} className={cx("flex gap-4 py-4 text-start", i > 0 && s.rule)}>
            <span className={cx(s.label, "w-6 shrink-0 pt-1 tabular-nums")} aria-hidden>
              {i + 1}
            </span>
            <span className="min-w-0 whitespace-pre-line">{x}</span>
          </li>
        ))}
      </ol>
    );
  if (variant === "cards")
    return (
      <ul className="grid gap-3 @xl:grid-cols-2">
        {items.map((x, i) => (
          <li key={i} className={cx(s.sheet, "whitespace-pre-line")}>
            {x}
          </li>
        ))}
      </ul>
    );
  const now = Math.min(at, items.length - 1);
  return (
    <div className="flex flex-col gap-8">
      <p key={now} className={cx(s.quote, "grid min-h-[30cqw] place-content-center")}>
        {items[now]}
      </p>
      {items.length > 1 && <Turn at={now} of={items.length} what="reason" onGo={setAt} />}
    </div>
  );
}

function Scripture({ p, variant }: ViewProps<"scripture">) {
  return (
    <div className={cx("flex flex-col gap-5", variant === "card" && s.sheet)}>
      {p.verse && <blockquote className={s.quote}>{p.verse}</blockquote>}
      <p className={s.label}>{p.reference}</p>
      {p.prayer && <p className={s.prose}>{p.prayer}</p>}
    </div>
  );
}

function Timeline({ p, variant }: ViewProps<"timeline">) {
  return (
    <ol className="flex flex-col gap-10">
      {p.items.map((x, i) => (
        <li key={i} className="flex flex-col gap-3">
          <p className={s.label}>
            {variant === "chapters" ? x.date.slice(0, 4) : longDateYear(x.date)}
          </p>
          <h3 className={cx(s.head, variant === "chapters" ? s.title : s.heading)}>{x.title}</h3>
          {x.photo && <Photo photo={x.photo} />}
          {x.body && <p className={s.prose}>{x.body}</p>}
        </li>
      ))}
    </ol>
  );
}

function Final({ p, variant }: ViewProps<"final">) {
  return (
    <div className="flex flex-col gap-6">
      {p.photo && <Photo photo={p.photo} />}
      <p className={cx(s.head, "whitespace-pre-line", variant === "grand" ? s.title : s.heading)}>
        <Words>{p.message}</Words>
      </p>
    </div>
  );
}

export const views: { [K in Kind]: ComponentType<ViewProps<K>> } = {
  hero: Hero,
  letter: Letter,
  gallery: Gallery,
  countdown: CountdownBlock,
  memory: Memory,
  reasons: Reasons,
  scripture: Scripture,
  timeline: Timeline,
  envelope: Envelope,
  gift: Gift,
  final: Final,
  quiz: Quiz,
  scratch: Scratch,
};

"use client";

import { useEffect, useState } from "react";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import { longDateYear } from "@/lib/dates";
import { Clock } from "../blocks/views";
import { REACTIONS, type Reaction } from "../registry";
import { wallAt } from "../schedule";
import type { Chapter, Reader } from "../schemas";
import { lookOf } from "./look";
import { Stage, type Reading } from "./stage";
import s from "./studio.module.css";
import { LookBox, ScopeProvider } from "./view";

/** The reader's own calendar day for an instant. */
const localDay = (instant: string) =>
  wallAt(Date.parse(instant), Intl.DateTimeFormat().resolvedOptions().timeZone).date;

export const chapterName = (c: Chapter) => c.label || longDateYear(localDay(c.opens_at));

const REACTION_WORDS: Record<Reaction, string> = {
  love: "I love this",
  joy: "So happy",
  tears: "I’m in tears",
  thankful: "Thank you",
  wow: "Wow",
};
export const reactionWords = (r: Reaction) => REACTION_WORDS[r];

/** Before anything has opened there is no design to borrow, so it is ours. */
const WAITING = lookOf({
  template_id: "editorial",
  template_version: 1,
  palette_id: "cream-ink",
  heading_font: "cormorant",
  body_font: "manrope",
  motion: "fade",
  intensity: "subtle",
});

/**
 * The whole of an experience as its recipient knows it: the countdown if there
 * is one, the chapters that have opened, and the one they are in. The
 * creator's preview draws this too, from a reader made out of the draft.
 */
export function Experience({
  reader,
  now,
  from,
  start,
  onBack,
  onOpen,
  onReact,
  banner,
}: {
  reader: Reader;
  now: number;
  /** Who made it. */
  from: string;
  /** Open this chapter straight away. */
  start?: string;
  onBack: () => void;
  onOpen?: (release: string) => void;
  onReact?: (release: string, reaction: Reaction | null) => void;
  banner?: React.ReactNode;
}) {
  const [showing, setShowing] = useState<string | null>(start ?? null);
  const [reading, setReading] = useState<Reading>({ still: false, plain: false });
  const endsAt = reader.countdown ? Date.parse(reader.countdown.ends_at) : undefined;
  const chapters = reader.chapters;
  const newest = chapters.at(-1);
  const earlier = chapters.slice(0, -1).reverse();
  const current = chapters.find((c) => c.id === showing);
  const look = newest ? lookOf(newest.theme) : WAITING;
  const scope = { look, still: reading.still, photo: () => undefined, endsAt, now };

  const open = (c: Chapter) => {
    setShowing(c.id);
    onOpen?.(c.id);
  };

  return (
    <ScopeProvider value={scope}>
      <LookBox look={look} still={reading.still} className="flex min-h-dvh flex-col">
        <div className={s.bar} style={{ paddingTop: "calc(var(--safe-top) + 6px)", minHeight: 54 }}>
          <button type="button" className={cx(s.button, s.bare)} onClick={onBack}>
            <Icon name="left" size={22} />
            Back
          </button>
        </div>
        {banner}
        <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-10 px-6 pb-16 pt-6 text-start">
          {!newest ? (
            <div className="my-auto flex flex-col gap-8 py-10">
              <h1 className={cx(s.head, s.title)}>
                {reader.teaser_title || "Something is coming"}
              </h1>
              <p className={s.note}>
                {from} is making something for you
                {reader.countdown && ` for ${longDateYear(reader.countdown.event_date)}`}.
              </p>
              <Clock big />
            </div>
          ) : (
            <>
              <header className={cx(s.move, "my-auto flex flex-col gap-5 pt-8")} data-motion="fade">
                <p className={s.note}>
                  {reader.stage === "archived" ? "Kept, from " : "From "}
                  {from}
                </p>
                <h1 className={cx(s.head, s.title)}>{chapterName(newest)}</h1>
                {newest.label && (
                  <p className={s.note}>{longDateYear(localDay(newest.opens_at))}</p>
                )}
                <div>
                  <button
                    type="button"
                    className={cx(s.button, "mt-2")}
                    onClick={() => open(newest)}
                  >
                    {newest.opened ? "Open it again" : "Open"}
                  </button>
                </div>
                {newest.reaction && (
                  <p className={s.note}>You said “{REACTION_WORDS[newest.reaction]}”.</p>
                )}
              </header>
              {endsAt !== undefined && (
                <section className="flex flex-col gap-4" aria-label="Countdown">
                  {reader.teaser_title && (
                    <h2 className={cx(s.head, s.heading)}>{reader.teaser_title}</h2>
                  )}
                  <Clock />
                </section>
              )}
              {earlier.length > 0 && (
                <section aria-label="Before this">
                  <h2 className={cx(s.label, "pb-2")}>Before this</h2>
                  <ul>
                    {earlier.map((c) => (
                      <li key={c.id} className={s.rule}>
                        <button
                          type="button"
                          onClick={() => open(c)}
                          className="flex min-h-16 w-full items-center gap-3 py-3 text-start"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">{chapterName(c)}</span>
                            <span className={cx(s.note, "block")}>
                              {c.opened ? longDateYear(localDay(c.opens_at)) : "Not opened yet"}
                            </span>
                          </span>
                          <Icon name="right" size={20} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </main>
      </LookBox>
      {current && (
        <Stage
          key={current.id}
          from={from}
          chapter={current}
          title={chapterName(current)}
          reading={reading}
          onReading={setReading}
          now={now}
          endsAt={endsAt}
          onClose={() => setShowing(null)}
          footer={
            onReact && (
              <Reactions
                value={current.reaction}
                to={from}
                onPick={(r) => onReact(current.id, r)}
              />
            )
          }
        />
      )}
    </ScopeProvider>
  );
}

function Reactions({
  value,
  to,
  onPick,
}: {
  value?: Reaction;
  to: string;
  onPick: (r: Reaction | null) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[520px] text-center">
      <p className="text-support">{value ? `${to} will see this` : `Tell ${to} how it felt`}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {REACTIONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={value === r}
            className={cx(s.button, value !== r && s.quiet, "!min-h-11 !px-4 !text-support")}
            onClick={() => onPick(value === r ? null : r)}
          >
            {REACTION_WORDS[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The server's clock, carried on from when it last told us. Ticks only when asked. */
export function useServerClock(serverNow: string, toldAt: number, tick: boolean): number {
  const offset = Date.parse(serverNow) - toldAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!tick) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [tick]);
  return Math.max(now, toldAt) + offset;
}

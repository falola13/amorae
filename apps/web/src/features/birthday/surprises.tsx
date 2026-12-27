"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { Button, Sheet, cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import type { SurpriseItem, SurprisesReceived } from "@/lib/api/types";
import { weekdayDate } from "@/lib/dates";
import {
  anotherNoteLine,
  clockLabel,
  dayTimeline,
  firstLine,
  localParts,
  noteForHome,
  openedNotes,
  openedReasons,
  untilLabel,
} from "./derive";
import { SealRevealOnTop, SealedLetter } from "./film";
import { useOpenSurprise } from "./hooks";
import { BirthdaySection, SectionHeading } from "./sections";

/*
 * What the birthday person is given in the week: a note each morning, the
 * day's moments at their times, and the reasons. Everything someone wrote is
 * set in Fraunces on the birthday's ivory card, the same stock as the letter,
 * in either theme. Plum marks the one thing to do (open it) and nothing else.
 */

const KICKER = "text-[12px] font-semibold uppercase tracking-[0.2em] text-stone";

/** A short note on the birthday's card: the letter's paper, a size down. */
export function NotePaper({
  text,
  from,
  className,
}: {
  text: string;
  from?: string;
  className?: string;
}) {
  return (
    <article
      data-selectable
      className={cx(
        "rounded-[18px] px-5 pb-5 pt-5 shadow-[0_18px_36px_-24px_rgba(20,5,12,0.6)]",
        className,
      )}
      style={{ backgroundColor: "#fbf7f0" }}
    >
      <div className="whitespace-pre-wrap font-text text-[18px] leading-[1.65] text-[#2a1d22]">
        {text}
      </div>
      {from ? (
        <p className="m-0 mt-3 text-right font-text text-[19px] italic leading-[1.4] text-[#7b2c4f]">
          {from}
        </p>
      ) : null}
    </article>
  );
}

/** The photographed wax seal, for something still closed. */
export function WaxSeal({ size = 44 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed local photograph, already sized
    <img
      src="/occasion/wax.webp"
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full"
    />
  );
}

/**
 * One surprise, opened for the first time: full screen, the seal breaks and
 * the words unfold. Reading it again later is quiet; this happens once.
 */
export function SurpriseReveal({
  item,
  from,
  timezone,
  onClose,
}: {
  item: SurpriseItem;
  from: string;
  timezone: string;
  onClose: () => void;
}) {
  return (
    <SealRevealOnTop
      label={`From ${from}`}
      onClose={onClose}
      action={{ label: "Keep it", onClick: onClose }}
    >
      <article
        data-selectable
        className="flex min-h-[280px] animate-rise-out flex-col rounded-[18px] px-7 pb-7 pt-7 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.7)]"
        style={{ backgroundColor: "#fbf7f0" }}
      >
        <p className="lining m-0 text-[12px] font-semibold uppercase tracking-[0.2em] text-[#7a6a5c]">
          {item.kind === "moment"
            ? clockLabel(item.opens_at, timezone)
            : weekdayDate(localParts(item.opens_at, timezone).date)}
        </p>
        <p
          className={cx(
            "m-0 my-auto whitespace-pre-wrap py-5 font-text text-[#2a1d22] [overflow-wrap:anywhere]",
            item.text.length > 160 ? "text-[20px] leading-[1.6]" : "text-[28px] leading-[1.35]",
          )}
        >
          {item.text}
        </p>
        <p className="m-0 text-right font-text text-[21px] italic text-[#7b2c4f]">{from}</p>
      </article>
    </SealRevealOnTop>
  );
}

/**
 * Home, in the days before my birthday, once a morning's note has opened.
 * Nothing at all before the first one: until then there is nothing to know.
 */
export function NoteHomeCard({
  received,
  from,
  timezone,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  timezone: string;
}) {
  const open = useOpenSurprise();
  const now = new Date();
  const note = noteForHome(received, timezone, now);
  if (!note) return null;
  return (
    <NoteCard
      note={note}
      from={from}
      timezone={timezone}
      another={anotherNoteLine(received, timezone, now)}
      onOpen={(id) => open.mutate(id)}
    />
  );
}

/**
 * One morning's note: sealed until its first tap, when the seal breaks full
 * screen. After that it keeps its first line, quietly, to be read again in
 * a sheet, and says when the next one opens.
 */
export function NoteCard({
  note,
  from,
  timezone,
  another,
  onOpen,
}: {
  note: SurpriseItem;
  from: string;
  timezone: string;
  another: string | null;
  onOpen: (id: string) => void;
}) {
  const [reading, setReading] = useState<SurpriseItem | null>(null);
  const [revealing, setRevealing] = useState<SurpriseItem | null>(null);
  return (
    <div className="mt-6">
      {note.opened_at ? (
        <button
          type="button"
          onClick={() => setReading(note)}
          aria-label={`A note from ${from}. Read it again`}
          className="press pebble flex w-full items-center gap-4 px-5 py-4 text-left text-ink"
        >
          <WaxSeal size={48} />
          <span className="flex min-w-0 grow flex-col">
            <span className="text-[16px] font-semibold">A note from {from}</span>
            <span className="mt-0.5 font-text text-[17px] italic leading-[1.45] text-stone">
              {`“${firstLine(note.text)}”`}
            </span>
            {another ? <span className="mt-1.5 text-support text-stone">{another}</span> : null}
          </span>
        </button>
      ) : (
        <SealedLetter
          title={`A note from ${from}`}
          note="Tap to break the seal"
          onOpen={() => {
            setRevealing(note);
            onOpen(note.id);
          }}
        />
      )}
      <NoteSheet note={reading} from={from} timezone={timezone} onClose={() => setReading(null)} />
      {revealing ? (
        <SurpriseReveal
          item={revealing}
          from={from}
          timezone={timezone}
          onClose={() => setRevealing(null)}
        />
      ) : null}
    </div>
  );
}

/** A morning note, unfolded on its paper. */
function NoteSheet({
  note,
  from,
  timezone,
  onClose,
}: {
  note: SurpriseItem | null;
  from: string;
  timezone: string;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={note !== null}
      onClose={onClose}
      title={`A note from ${from}`}
      labelledBy="birthday-note-h"
    >
      {note ? (
        <>
          <p className="m-0 -mt-2 text-support text-stone">
            {weekdayDate(localParts(note.opens_at, timezone).date)}, opened at{" "}
            {clockLabel(note.opens_at, timezone)}
          </p>
          <NotePaper text={note.text} from={from} className="animate-unfold" />
          <Button variant="text" onClick={onClose}>
            Done
          </Button>
        </>
      ) : null}
    </Sheet>
  );
}

/**
 * My birthday's moments as a column of the day: each one's time, and either
 * its words on paper, the sealed letter to break open when it has opened
 * unread, or the wax and when it opens, the next one counting down. It keeps itself current: the query
 * asks again just after the next one is due, and on coming back to the app.
 */
export function YourDay({
  received,
  from,
  timezone,
  onOpen,
  past = false,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  timezone: string;
  onOpen: (id: string) => void;
  /** A birthday gone by, looked back on. */
  past?: boolean;
}) {
  const [revealing, setRevealing] = useState<SurpriseItem | null>(null);
  const entries = dayTimeline(received);
  if (entries.length === 0) return null;
  const next = entries.find((e) => !e.open);
  const sealedLeft = entries.filter((e) => !e.open).length;
  return (
    <BirthdaySection id="your-day">
      <SectionHeading
        kicker={past ? "On the day" : "Today"}
        sub={
          past
            ? "Hour by hour, as it opened."
            : sealedLeft > 0
              ? `${from} planned these. Each one opens at its time.`
              : `${from} planned these for you.`
        }
      >
        {past ? "How it went" : "Your day"}
      </SectionHeading>
      <ol className="m-0 flex list-none flex-col border-l border-line p-0">
        {entries.map((e) => {
          const time = clockLabel(e.opens_at, timezone);
          const unread = e.open && !e.item.opened_at;
          return (
            <li key={e.id} className="relative pb-9 pl-6 last:pb-0">
              <span
                aria-hidden="true"
                className={cx(
                  "absolute -left-[5px] top-[7px] h-[9px] w-[9px] rounded-full",
                  unread ? "bg-plum" : e.open ? "bg-stone" : "bg-edge",
                )}
              />
              <p className="lining m-0 text-[13px] font-semibold uppercase tracking-[0.16em] text-stone">
                {time}
              </p>
              <div className="mt-3">
                {!e.open ? (
                  <div className="flex items-center gap-4">
                    <WaxSeal />
                    <span className="font-text text-[18px] italic text-stone">
                      {e === next ? <Countdown opensAt={e.opens_at} /> : `Sealed until ${time}`}
                    </span>
                  </div>
                ) : unread ? (
                  <SealedLetter
                    title={`Something from ${from}`}
                    note="Tap to break the seal"
                    onOpen={() => {
                      setRevealing(e.item);
                      onOpen(e.id);
                    }}
                  />
                ) : (
                  <NotePaper text={e.item.text} className="animate-unfold" />
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {revealing ? (
        <SurpriseReveal
          item={revealing}
          from={from}
          timezone={timezone}
          onClose={() => setRevealing(null)}
        />
      ) : null}
    </BirthdaySection>
  );
}

/** "Opens in 2 h 14 min", kept true while it is on screen. */
export function Countdown({ opensAt }: { opensAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  return <>Opens {untilLabel(opensAt, now)}</>;
}

/** How long a turned card takes to leave (globals.css, --animate-toss). */
const TOSS = 420;

/**
 * The reasons, a stack of cards: "Reason 3 of 30" and one reason, and Next
 * (or a swipe) tosses it aside for the following. The last card is the writer's promise.
 * Each is marked read as it is shown, so the writer can see they were.
 */
export function ReasonsDeck({
  received,
  from,
  onOpen,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  onOpen: (id: string) => void;
}) {
  const reasons = openedReasons(received);
  const [at, setAt] = useState(0);
  const [tossed, setTossed] = useState<number | null>(null);
  const calm = useReducedMotion();
  const touchX = useRef<number | null>(null);
  // Asked once per reason per visit; the server is idempotent, this only saves the calls.
  const asked = useRef(new Set<string>());
  const n = reasons.length;
  const i = Math.min(at, n);
  const current = i < n ? reasons[i] : null;
  const unreadId = current && !current.opened_at ? current.id : null;

  useEffect(() => {
    if (!unreadId || asked.current.has(unreadId)) return;
    asked.current.add(unreadId);
    onOpen(unreadId);
  }, [unreadId, onOpen]);

  // The card on its way out is only a picture of itself: gone after a beat.
  useEffect(() => {
    if (tossed === null) return;
    const t = setTimeout(() => setTossed(null), TOSS);
    return () => clearTimeout(t);
  }, [tossed]);

  if (n === 0) return null;
  const last = i >= n;
  const forward = () => {
    if (!calm) setTossed(i);
    setAt(last ? 0 : i + 1);
  };
  const back = () => {
    setTossed(null);
    setAt(Math.max(0, i - 1));
  };
  return (
    <BirthdaySection id="reasons">
      <SectionHeading
        kicker="Reasons"
        sub={`${n === 1 ? "One reason" : `${n} reasons`}, opened at midnight.`}
      >
        Why {from} loves you
      </SectionHeading>
      <div
        className="relative touch-pan-y"
        onTouchStart={(e) => {
          touchX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          const moved = touchX.current === null ? 0 : e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (moved < -48) forward();
          else if (moved > 48 && i > 0) back();
        }}
      >
        {/* The cards still underneath, while there are any. */}
        {!last ? (
          <>
            <div
              aria-hidden="true"
              className="absolute inset-0 rotate-[2.4deg] rounded-[18px] bg-[#e4dacb] shadow-[0_18px_36px_-24px_rgba(40,25,15,0.5)]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 -rotate-[1.3deg] rounded-[18px] bg-[#efe7da] shadow-[0_18px_36px_-24px_rgba(40,25,15,0.5)]"
            />
          </>
        ) : null}
        <div aria-live="polite" className="relative">
          <ReasonCard at={i} n={n} text={current?.text ?? null} from={from} />
        </div>
        {tossed !== null ? (
          <div
            key={tossed}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-toss"
          >
            <ReasonCard at={tossed} n={n} text={reasons[tossed]?.text ?? null} from={from} />
          </div>
        ) : null}
      </div>
      <div className="mt-5 flex items-center justify-between">
        {i > 0 ? (
          <button
            type="button"
            onClick={back}
            className="press flex h-11 items-center gap-1 px-1 text-[15px] font-semibold text-ink"
          >
            <Icon name="left" size={16} /> Back
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={forward}
          className="press flex h-11 items-center gap-1 px-1 text-[16px] font-semibold text-plum"
        >
          {last ? "From the first" : "Next"}
          {last ? null : <Icon name="right" size={16} />}
        </button>
      </div>
    </BirthdaySection>
  );
}

/** One reason on its card; past the last of them, the writer's promise. */
function ReasonCard({
  at,
  n,
  text,
  from,
}: {
  at: number;
  n: number;
  text: string | null;
  from: string;
}) {
  const last = text === null;
  return (
    <article
      data-selectable
      className="flex min-h-[300px] flex-col rounded-[18px] px-6 pb-6 pt-6 shadow-[0_22px_44px_-26px_rgba(40,25,15,0.55)]"
      style={{ backgroundColor: "#fbf7f0" }}
    >
      <p className="lining m-0 text-[12px] font-semibold uppercase tracking-[0.2em] text-[#7a6a5c]">
        {last ? "And" : `Reason ${at + 1} of ${n}`}
      </p>
      <p
        className={cx(
          "m-0 mt-5 grow whitespace-pre-wrap font-text text-[#2a1d22] [overflow-wrap:anywhere]",
          (text?.length ?? 0) > 120 ? "text-[22px] leading-[1.45]" : "text-[30px] leading-[1.25]",
          last && "italic",
        )}
      >
        {last ? "And every day I’ll find more." : text}
      </p>
      {last ? (
        <p className="m-0 mt-4 text-right font-text text-[19px] italic text-[#7b2c4f]">{from}</p>
      ) : null}
    </article>
  );
}

/**
 * The morning notes so far, oldest first. Before the birthday they are the
 * week's own thread, shown open; on the day they fold away at the bottom.
 */
export function NotesSoFar({
  received,
  from,
  timezone,
  onOpen,
  collapsed = false,
  past = false,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  timezone: string;
  onOpen: (id: string) => void;
  collapsed?: boolean;
  /** A birthday gone by, looked back on. */
  past?: boolean;
}) {
  const [revealing, setRevealing] = useState<SurpriseItem | null>(null);
  const notes = openedNotes(received);
  if (notes.length === 0) return null;
  const list = (
    <ol className="m-0 flex list-none flex-col gap-6 p-0">
      {notes.map((n) => (
        <li key={n.id}>
          <p className={cx("m-0 mb-2.5", KICKER)}>
            {weekdayDate(localParts(n.opens_at, timezone).date)}
          </p>
          {n.opened_at ? (
            <NotePaper text={n.text} from={from} />
          ) : (
            <SealedLetter
              title={`A note from ${from}`}
              note="Tap to break the seal"
              onOpen={() => {
                setRevealing(n);
                onOpen(n.id);
              }}
            />
          )}
        </li>
      ))}
    </ol>
  );
  const reveal = revealing ? (
    <SurpriseReveal
      item={revealing}
      from={from}
      timezone={timezone}
      onClose={() => setRevealing(null)}
    />
  ) : null;
  const title = `${notes.length === 1 ? "A note" : `${notes.length} notes`} from ${from}`;

  if (!collapsed) {
    return (
      <BirthdaySection id="notes">
        <SectionHeading
          kicker={past ? "Before the day" : "Notes so far"}
          sub="One each morning, the week before."
        >
          {title}
        </SectionHeading>
        {list}
        {reveal}
      </BirthdaySection>
    );
  }
  return (
    <BirthdaySection id="notes">
      <details className="group">
        <summary className="press flex cursor-pointer list-none items-center gap-3">
          <span className="flex grow flex-col">
            <span className={KICKER}>Notes so far</span>
            <span className="mt-2 font-text text-title font-normal text-ink">{title}</span>
          </span>
          <Icon
            name="down"
            size={18}
            className="shrink-0 text-stone transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="mt-6">{list}</div>
      </details>
      {reveal}
    </BirthdaySection>
  );
}

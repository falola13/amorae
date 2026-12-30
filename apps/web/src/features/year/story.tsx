"use client";

import { type CSSProperties, useEffect, useState } from "react";

import { cx, Decode, Odometer } from "@/components/ui/kit";
import { STAGE_PRIMARY, STAGE_TEXT, Stage } from "@/features/birthday/film";
import { Prints, useArrived } from "@/features/birthday/prints";
import type { Couple, YearBook, YearFirst } from "@/lib/api/types";
import { iso, longDate, monthName } from "@/lib/dates";
import { today } from "@/lib/today";
import { daysLeft, lineSize, markYearSeen, pulse, type YearPage, yearPages } from "./pages";

/* Our year, played: a dark stage, one thought to a page, their own words set
   large. Type and their own photographs only. A tap goes on, a tap at the
   left edge goes back, and nothing moves by itself except the photographs. */

const FAINT = "text-[#e6dccf]";
const KICKER = cx("lining text-[12px] font-semibold uppercase tracking-[0.2em]", FAINT);

/** Back and Close, at the head of the stage. */
const TOP = "press min-h-11 px-4 text-[14px] font-semibold text-[#fbf7f0]";

/** The nth thing on a page to arrive. */
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

const first = (name: string | undefined) => name?.split(" ")[0] ?? "";

/** How a line is set, by how much of it there is. */
const LINE = {
  lg: "text-[32px] leading-[1.18] tracking-[-0.015em]",
  md: "text-[25px] leading-[1.25] tracking-[-0.01em]",
  sm: "text-[19px] leading-[1.42]",
} as const;

const MONTHS = "JFMAMJJASOND".split("");

/**
 * The year's pulse along the foot of the page: a bar a month, as tall as the
 * month was full, the one the page is about lit.
 */
function Pulse({ levels, month }: { levels: number[]; month: number | null }) {
  return (
    <div
      role="img"
      aria-label={
        month === null
          ? "The year, month by month"
          : `The year, month by month. This page is from ${monthName(`2000-${String(month + 1).padStart(2, "0")}-01`)}.`
      }
      className="mx-auto grid w-full max-w-[420px] grid-cols-12 items-end gap-[5px] px-7"
    >
      {levels.map((level, i) => {
        const lit = month === i;
        return (
          <span key={i} aria-hidden="true" className="flex flex-col items-center gap-1.5">
            <span className="flex h-[30px] w-full items-end">
              <span
                className={cx(
                  "year-bar block w-full rounded-[2px] bg-[#fbf7f0] transition-opacity duration-500",
                  lit ? "opacity-100" : month === null ? "opacity-40" : "opacity-[0.18]",
                )}
                style={{ ...nth(i), height: `${Math.max(2, Math.round(level * 30))}px` }}
              />
            </span>
            <span
              className={cx(
                "text-[10px] font-semibold leading-none transition-opacity duration-500",
                lit ? "opacity-100" : "opacity-40",
              )}
            >
              {MONTHS[i]}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** How far through the story: a thin line a page. */
function Progress({ at, of }: { at: number; of: number }) {
  return (
    <div
      role="img"
      aria-label={`Page ${at + 1} of ${of}`}
      className="flex gap-[3px] px-4"
      style={{ paddingTop: "calc(var(--safe-top) + 10px)" }}
    >
      {Array.from({ length: of }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={cx(
            "h-[2px] grow basis-0 rounded-full bg-[#fbf7f0] transition-opacity duration-300",
            i <= at ? "opacity-100" : "opacity-20",
          )}
        />
      ))}
    </div>
  );
}

/** Their words, set large. A short line writes itself in; a long one simply arrives. */
function Words({ text, i }: { text: string; i: number }) {
  const size = lineSize(text);
  return (
    <p className={cx("year-in m-0 font-text [overflow-wrap:anywhere]", LINE[size])} style={nth(i)}>
      {size === "lg" ? <Decode text={`“${text.trim()}”`} /> : `“${text.trim()}”`}
    </p>
  );
}

const FIRSTS: Record<YearFirst["type"], string> = {
  question: "a question you both answered",
  prayer: "a prayer",
  memory: "a memory",
  plan: "a plan you kept",
  note: "a note of thanks",
  journal: "a page in the journal",
};

function PageBody({
  page,
  book,
  names,
  onNext,
  onAgain,
  onClose,
}: {
  page: YearPage;
  book: YearBook;
  names: { me: string; partner: string; of: (id: string) => string };
  onNext: () => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  // A button on a page is its own tap, not the page's.
  const own = (fn: () => void) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    fn();
  };

  switch (page.kind) {
    case "cover":
      return (
        <div className="flex flex-col items-center text-center">
          <span className={cx("year-in", KICKER)} style={nth(0)}>
            Our year
          </span>
          <h1
            id="year-title"
            className="year-in m-0 mt-5 font-text text-[clamp(96px,30vw,168px)] font-normal leading-[0.9] tracking-[-0.04em]"
            style={nth(1)}
          >
            <Odometer value={book.year} />
          </h1>
          <p className="year-in m-0 mt-6 font-text text-[24px] leading-tight" style={nth(4)}>
            {names.partner ? `${names.me} & ${names.partner}` : names.me}
          </p>
          <p className={cx("year-in m-0 mt-3 text-[16px] leading-relaxed", FAINT)} style={nth(5)}>
            The year, in your own words.
          </p>
          <button
            type="button"
            onClick={own(onNext)}
            className={cx("year-in mt-10 max-w-[320px]", STAGE_PRIMARY)}
            style={nth(7)}
          >
            Open it
          </button>
          <p className={cx("year-in m-0 mt-4 text-[14px]", FAINT)} style={nth(8)}>
            Every line in it is one of yours.
          </p>
        </div>
      );

    case "days":
      return (
        <div>
          <span className={cx("year-in block", KICKER)} style={nth(0)}>
            {book.over ? "That year" : "This year"}
          </span>
          <p className="year-in m-0 mt-5 font-text text-[25px] leading-[1.25]" style={nth(1)}>
            You showed up for each other on
          </p>
          <p
            className="year-in m-0 mt-2 font-text text-[clamp(88px,27vw,150px)] leading-[0.95] tracking-[-0.04em]"
            style={nth(2)}
          >
            <Odometer value={page.days} />
          </p>
          <p className="year-in m-0 font-text text-[25px] leading-[1.25]" style={nth(3)}>
            {page.days === 1 ? "day." : "different days."}
          </p>
          {page.busiest !== null ? (
            <p className={cx("year-in m-0 mt-7 text-[17px] leading-relaxed", FAINT)} style={nth(6)}>
              {monthName(`${book.year}-${String(page.busiest + 1).padStart(2, "0")}-01`)} most of
              all.
            </p>
          ) : null}
          {page.first ? (
            <p className={cx("year-in m-0 mt-2 text-[17px] leading-relaxed", FAINT)} style={nth(7)}>
              It began on {longDate(page.first.date)}, with {FIRSTS[page.first.type]}
              {page.first.title ? (
                <>
                  : <span className="font-text text-[#fbf7f0]">{page.first.title}</span>
                </>
              ) : (
                "."
              )}
            </p>
          ) : null}
        </div>
      );

    case "question": {
      const q = page.question;
      // Mine first, so each of them reads their own side first.
      const answers = [...q.answers].sort(
        (a, b) =>
          Number(names.of(b.author_id) === names.me) - Number(names.of(a.author_id) === names.me),
      );
      return (
        <div>
          <span className={cx("year-in block", KICKER)} style={nth(0)}>
            {longDate(q.asked_on)} · You were both asked
          </span>
          <p
            className="year-in m-0 mt-4 font-text text-[24px] leading-[1.25] tracking-[-0.01em] [overflow-wrap:anywhere]"
            style={nth(1)}
          >
            {q.question}
          </p>
          <div className="mt-7 flex flex-col gap-6">
            {answers.map((a, i) => (
              <div
                key={a.author_id}
                className="year-in border-l-2 border-[#7b2c4f] pl-4"
                style={nth(3 + i * 2)}
              >
                <span className={KICKER}>{names.of(a.author_id)}</span>
                <p
                  className={cx(
                    "m-0 mt-1.5 font-text [overflow-wrap:anywhere]",
                    lineSize(a.text) === "sm"
                      ? "text-[17px] leading-[1.45]"
                      : "text-[21px] leading-[1.32]",
                  )}
                >
                  {a.text.trim()}
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "note": {
      const from = names.of(page.note.from_id);
      const to = from === names.me ? names.partner : names.me;
      return (
        <div>
          <span className={cx("year-in block", KICKER)} style={nth(0)}>
            {longDate(page.note.date)} · {from}
            {to ? ` to ${to}` : ""}
          </span>
          <div className="mt-5">
            <Words text={page.note.text} i={1} />
          </div>
        </div>
      );
    }

    case "journal":
      return (
        <div>
          <span className={cx("year-in block", KICKER)} style={nth(0)}>
            {longDate(page.entry.date)} · {names.of(page.entry.author_id)}, in the journal
          </span>
          <div className="mt-5">
            <Words text={page.entry.text} i={1} />
          </div>
        </div>
      );

    case "answered":
      return (
        <div>
          <span className={cx("year-in block", KICKER)} style={nth(0)}>
            {longDate(page.prayer.on)} · A prayer answered
          </span>
          <p className={cx("year-in m-0 mt-5 text-[17px]", FAINT)} style={nth(1)}>
            You prayed about
          </p>
          <p
            className="year-in m-0 mt-1 font-text text-[32px] leading-[1.16] tracking-[-0.015em] [overflow-wrap:anywhere]"
            style={nth(2)}
          >
            {page.prayer.title}
          </p>
          {page.prayer.note ? (
            <p
              className={cx(
                "year-in m-0 mt-6 border-l-2 border-[#7b2c4f] pl-4 font-text text-[20px] leading-[1.38] [overflow-wrap:anywhere]",
                FAINT,
              )}
              style={nth(4)}
            >
              {page.prayer.note.trim()}
            </p>
          ) : null}
        </div>
      );

    case "numbers":
      return (
        <div>
          <span className={cx("year-in block", KICKER)} style={nth(0)}>
            {book.year}, counted
          </span>
          <ul className="m-0 mt-5 flex list-none flex-col p-0">
            {page.rows.map((row, i) => (
              <li
                key={row.key}
                className="year-in flex items-baseline gap-4 border-b border-[#fbf7f0]/12 py-[9px] last:border-b-0"
                style={nth(1 + i)}
              >
                <span className="w-[4.2ch] shrink-0 text-right font-text text-[27px] leading-none tracking-[-0.02em]">
                  <Odometer value={row.value} />
                </span>
                <span className={cx("text-[15px] leading-snug", FAINT)}>{row.label}</span>
              </li>
            ))}
          </ul>
        </div>
      );

    case "end": {
      const left = daysLeft(book, iso(today()));
      return (
        <div className="flex flex-col items-center text-center">
          <span className={cx("year-in", KICKER)} style={nth(0)}>
            The last page
          </span>
          <p
            className="year-in m-0 mt-5 font-text text-[40px] leading-[1.08] tracking-[-0.02em]"
            style={nth(1)}
          >
            That was {book.year}.
          </p>
          <p
            className={cx("year-in m-0 mt-4 max-w-[300px] text-[17px] leading-relaxed", FAINT)}
            style={nth(3)}
          >
            {left > 0
              ? `There ${left === 1 ? "is still a day" : `are still ${left} days`} left to add to it.`
              : `Here’s to ${book.year + 1}, ${names.partner ? "the two of you" : names.me}.`}
          </p>
          <button
            type="button"
            onClick={own(onClose)}
            className={cx("year-in mt-10 max-w-[320px]", STAGE_PRIMARY)}
            style={nth(5)}
          >
            Close the book
          </button>
          <button
            type="button"
            onClick={own(onAgain)}
            className={cx("year-in mt-2 max-w-[320px]", STAGE_TEXT)}
            style={nth(6)}
          >
            Read it again
          </button>
          <p className={cx("year-in m-0 mt-3 text-[14px]", FAINT)} style={nth(7)}>
            It stays under Our story.
          </p>
        </div>
      );
    }

    case "photos":
      return null;
  }
}

/** One year, played from its cover to its last page. */
export function YearStory({
  book,
  couple,
  onClose,
}: {
  book: YearBook;
  couple: Couple;
  onClose: () => void;
}) {
  const pages = yearPages(book);
  const [at, setAt] = useState(0);
  const page = pages[Math.min(at, pages.length - 1)];
  const last = pages.length - 1;

  const next = () => setAt((n) => Math.min(n + 1, last));
  const back = () => setAt((n) => Math.max(n - 1, 0));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setAt((n) => Math.min(n + 1, last));
      if (e.key === "ArrowLeft") setAt((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  // Read to the end once, and Home stops saying it is waiting.
  useEffect(() => {
    if (page.kind === "end") markYearSeen(couple.id, book.year);
  }, [page.kind, couple.id, book.year]);

  const me = first(couple.me.display_name);
  const partner = first(couple.partner?.display_name);
  const names = {
    me,
    partner,
    of: (id: string) => (id === couple.me.id ? me : id === couple.partner?.id ? partner : ""),
  };

  // Fetched from the first page on, so the pile is ready when it is reached.
  const arrived = useArrived(book.photos);
  // Behind their words, one of their own photographs, far back and without its colour.
  const lineAt = pages.slice(0, at + 1).filter((p) => p.month !== null && p.kind !== "days").length;
  const behind =
    arrived.length > 0 && page.month !== null && page.kind !== "days"
      ? arrived[(lineAt - 1) % arrived.length]
      : null;

  const levels = pulse(book);
  const ribbon = page.kind !== "cover" && page.kind !== "photos";

  return (
    <Stage labelledBy="year-title" onClose={onClose}>
      {behind ? (
        <div key={behind.id} aria-hidden="true" className="absolute inset-0 animate-fade">
          {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
          <img
            src={behind.url}
            alt=""
            className="h-full w-full animate-settle object-cover opacity-[0.18] brightness-[0.55] contrast-125 grayscale"
          />
        </div>
      ) : null}

      <div className="relative z-10">
        <Progress at={at} of={pages.length} />
        <div className="flex items-center justify-between px-1">
          <button type="button" onClick={back} className={cx(TOP, at === 0 && "invisible")}>
            Back
          </button>
          <button type="button" onClick={onClose} className={cx(TOP)}>
            Close
          </button>
        </div>
      </div>

      {page.kind === "photos" ? (
        <div className="relative min-h-0 flex-1">
          <h2 className="sr-only">The year in photographs</h2>
          <Prints key={page.id} photos={arrived} of={page.photos.length} onDone={next} />
        </div>
      ) : (
        // A tap anywhere goes on; at the left edge, back. Back and the page's
        // own buttons do the same for a keyboard, with the arrow keys.
        <div
          role="presentation"
          onClick={(e) => (at > 0 && e.clientX < window.innerWidth * 0.28 ? back() : next())}
          className="relative z-0 flex min-h-0 flex-1 cursor-pointer flex-col overflow-y-auto"
        >
          <div
            key={page.id}
            className="mx-auto my-auto w-full max-w-[560px] px-7 py-6"
            aria-live="polite"
          >
            <PageBody
              page={page}
              book={book}
              names={names}
              onNext={next}
              onAgain={() => setAt(0)}
              onClose={onClose}
            />
          </div>
        </div>
      )}

      {ribbon ? (
        <div className="relative z-10 animate-fade pb-safe">
          <div className="pb-4 pt-2">
            <Pulse levels={levels} month={page.month} />
          </div>
        </div>
      ) : null}
      {at === 0 ? (
        <p
          className={cx(
            "pointer-events-none relative z-10 m-0 animate-occasion-4 pb-safe text-center text-[13px]",
            FAINT,
          )}
        >
          <span className="block pb-5">Tap to turn the page</span>
        </p>
      ) : null}
    </Stage>
  );
}

/** While the year is being gathered, or when it would not open. */
export function YearWaiting({
  title,
  text,
  onClose,
  onRetry,
  busy,
}: {
  title: string;
  text: string;
  onClose: () => void;
  onRetry?: () => void;
  busy?: boolean;
}) {
  return (
    <Stage labelledBy="year-waiting" onClose={onClose}>
      <div
        className="flex items-center justify-end px-1"
        style={{ paddingTop: "calc(var(--safe-top) + 12px)" }}
      >
        <button type="button" onClick={onClose} className={cx(TOP)}>
          Close
        </button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <h1
          id="year-waiting"
          className={cx(
            "m-0 font-text text-[30px] font-normal leading-tight",
            busy && "animate-breathe",
          )}
        >
          {title}
        </h1>
        <p className={cx("m-0 mt-3 max-w-[300px] text-[16px] leading-relaxed", FAINT)}>{text}</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className={cx("mt-8 max-w-[320px]", STAGE_PRIMARY)}
          >
            Try again
          </button>
        ) : null}
      </div>
    </Stage>
  );
}

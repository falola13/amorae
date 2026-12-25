"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { Button, Sheet, cx } from "@/components/ui/kit";
import type { SurpriseItem, SurprisesReceived } from "@/lib/api/types";
import { dayName, weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import {
  anotherNoteLine,
  clockLabel,
  dayTimeline,
  daysToBirthday,
  firstLine,
  localParts,
  nextMoment,
  noteForHome,
  openedNotes,
  openedReasons,
} from "./derive";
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

/** The birthday's plum wax seal, small, with the sender's initial. */
export function WaxSeal({ from, size = 30 }: { from: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-[#5b2a4a] font-text italic text-[#f4e9ee]"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.46),
        boxShadow: "0 2px 4px rgba(40,15,30,0.28), inset 0 0 0 2px #6a3457",
      }}
    >
      {from.slice(0, 1)}
    </span>
  );
}

/**
 * Something opened and not read yet: the paper, folded, with the plum dot.
 * Tapping marks it read, and the cache shows the words at once.
 */
function Unread({
  label,
  onOpen,
  className,
}: {
  label: string;
  onOpen: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        "press flex w-full items-center gap-3 rounded-[18px] px-5 py-4 text-left shadow-[0_18px_36px_-24px_rgba(20,5,12,0.6)]",
        className,
      )}
      style={{ backgroundColor: "#fbf7f0" }}
    >
      <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-plum" />
      <span className="flex grow flex-col">
        <span className="font-text text-[18px] italic text-[#2a1d22]">{label}</span>
        <span className="text-[13px] font-semibold uppercase tracking-[0.16em] text-[#7a6a5c]">
          Tap to open
        </span>
      </span>
    </button>
  );
}

/**
 * Home, in the days before my birthday, once a morning's note has opened:
 * the note's photograph, then on paper below it how many days are left and
 * who it is from. Tapped, the note unfolds in a sheet and is marked read;
 * after that the card keeps its first line, quietly, and says when the next
 * one opens. Nothing at all before the first note: until then there is
 * nothing to know.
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
  const [reading, setReading] = useState<SurpriseItem | null>(null);
  const open = useOpenSurprise();
  const now = new Date();
  const note = noteForHome(received, timezone, now);
  if (!note || !received) return null;
  const another = anotherNoteLine(received, timezone, now);
  const read = note.opened_at !== null;
  const on = localParts(note.opens_at, timezone).date;
  const when = on === localParts(now.toISOString(), timezone).date ? "this" : dayName(on);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setReading(note);
          if (!read) open.mutate(note.id);
        }}
        aria-label={`A note from ${from}. ${read ? "Read it again" : "Open it"}`}
        className="press pebble mt-6 block w-full overflow-hidden p-0 text-left text-ink"
      >
        <div aria-hidden="true" className="note-art w-full" />
        <div className="flex flex-col px-[22px] pb-5 pt-4">
          <span className={KICKER}>{daysToBirthday(received.days_until)}</span>
          <span className="mt-2 font-text text-section">A note from {from}</span>
          {read ? (
            <span className="mt-1.5 font-text text-[17px] italic leading-[1.5] text-stone">
              {`“${firstLine(note.text)}”`}
            </span>
          ) : (
            <span className="mt-2 inline-flex items-center gap-2 text-[15px] font-semibold text-plum">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-plum" />
              It opened {when} morning. Tap to read it.
            </span>
          )}
          {read && another ? <span className="mt-3 text-support text-stone">{another}</span> : null}
        </div>
      </button>
      <NoteSheet note={reading} from={from} timezone={timezone} onClose={() => setReading(null)} />
    </>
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
 * Home, on my birthday: one quiet line under the greeting about the day's
 * moments. Something opened and unread first; otherwise when the next opens.
 */
export function NextSurpriseLine({
  received,
  from,
  timezone,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  timezone: string;
}) {
  const unread = dayTimeline(received).some((e) => e.open && !e.item.opened_at);
  const next = nextMoment(received, new Date());
  const line = unread
    ? `Something from ${from} has opened.`
    : next
      ? `Next surprise at ${clockLabel(next.opens_at, timezone)}.`
      : null;
  if (!line) return null;
  return (
    <Link
      href={`${routes.birthday()}#your-day`}
      className="press mt-6 inline-flex min-h-11 items-center gap-2 font-text text-[18px] italic text-stone no-underline"
    >
      {unread ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-plum" /> : null}
      {line}
      <Icon name="right" size={16} />
    </Link>
  );
}

/**
 * My birthday's moments as a column of the day: each one's time, and either
 * its words on paper, the folded paper with a plum dot when it has opened
 * unread, or the seal and when it opens. It keeps itself current: the query
 * asks again just after the next one is due, and on coming back to the app.
 */
export function YourDay({
  received,
  from,
  timezone,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  timezone: string;
}) {
  const open = useOpenSurprise();
  const entries = dayTimeline(received);
  if (entries.length === 0) return null;
  const sealedLeft = entries.filter((e) => !e.open).length;
  return (
    <BirthdaySection id="your-day">
      <SectionHeading
        kicker="Today"
        sub={
          sealedLeft > 0
            ? `${from} planned these. Each one opens at its time.`
            : `${from} planned these for you.`
        }
      >
        Your day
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
                  <div className="flex items-center gap-3">
                    <WaxSeal from={from} />
                    <span className="font-text text-[17px] italic text-stone">Opens at {time}</span>
                  </div>
                ) : unread ? (
                  <Unread label={`Something from ${from}`} onOpen={() => open.mutate(e.id)} />
                ) : (
                  <NotePaper text={e.item.text} className="animate-unfold" />
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </BirthdaySection>
  );
}

/**
 * The reasons, one card at a time: "Reason 3 of 30" and one reason, and
 * Next to turn to the following. The last card is the writer's promise.
 * Each is marked read as it is shown, so the writer can see they were.
 */
export function ReasonsDeck({
  received,
  from,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
}) {
  const reasons = openedReasons(received);
  const [at, setAt] = useState(0);
  const { mutate: markRead } = useOpenSurprise();
  // Asked once per reason per visit; the server is idempotent, this only saves the calls.
  const asked = useRef(new Set<string>());
  const n = reasons.length;
  const i = Math.min(at, n);
  const current = i < n ? reasons[i] : null;
  const unreadId = current && !current.opened_at ? current.id : null;

  useEffect(() => {
    if (!unreadId || asked.current.has(unreadId)) return;
    asked.current.add(unreadId);
    markRead(unreadId);
  }, [unreadId, markRead]);

  if (n === 0) return null;
  const last = i >= n;
  return (
    <BirthdaySection id="reasons">
      <SectionHeading
        kicker="Reasons"
        sub={`${n === 1 ? "One reason" : `${n} reasons`}, opened at midnight.`}
      >
        Why {from} loves you
      </SectionHeading>
      <div aria-live="polite">
        <article
          key={i}
          data-selectable
          className="flex min-h-[240px] animate-fade flex-col rounded-[18px] px-6 pb-6 pt-6 shadow-[0_22px_44px_-26px_rgba(40,25,15,0.55)]"
          style={{ backgroundColor: "#fbf7f0" }}
        >
          <p className="lining m-0 text-[12px] font-semibold uppercase tracking-[0.2em] text-[#7a6a5c]">
            {last ? "And" : `Reason ${i + 1} of ${n}`}
          </p>
          <p
            className={cx(
              "m-0 mt-5 grow whitespace-pre-wrap font-text text-[22px] leading-[1.45] text-[#2a1d22]",
              last && "italic",
            )}
          >
            {last ? "And every day I’ll find more." : current?.text}
          </p>
          {last ? (
            <p className="m-0 mt-4 text-right font-text text-[19px] italic text-[#7b2c4f]">
              {from}
            </p>
          ) : null}
        </article>
      </div>
      <div className="mt-3 flex items-center justify-between">
        {i > 0 ? (
          <button
            type="button"
            onClick={() => setAt(i - 1)}
            className="press flex h-11 items-center gap-1 px-1 text-[15px] font-semibold text-ink"
          >
            <Icon name="left" size={16} /> Back
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => setAt(last ? 0 : i + 1)}
          className="press flex h-11 items-center gap-1 px-1 text-[16px] font-semibold text-plum"
        >
          {last ? "From the first" : "Next"}
          {last ? null : <Icon name="right" size={16} />}
        </button>
      </div>
    </BirthdaySection>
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
  collapsed = false,
}: {
  received: SurprisesReceived | null | undefined;
  from: string;
  timezone: string;
  collapsed?: boolean;
}) {
  const open = useOpenSurprise();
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
            <Unread label={`A note from ${from}`} onOpen={() => open.mutate(n.id)} />
          )}
        </li>
      ))}
    </ol>
  );
  const title = `${notes.length === 1 ? "A note" : `${notes.length} notes`} from ${from}`;

  if (!collapsed) {
    return (
      <BirthdaySection id="notes">
        <SectionHeading kicker="Notes so far" sub="One each morning, the week before.">
          {title}
        </SectionHeading>
        {list}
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
    </BirthdaySection>
  );
}

"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Icon } from "@/components/icons";
import { BareTextarea, Button, Field, Para, Sheet, Spinner, cx } from "@/components/ui/kit";
import type { SurpriseItem, SurprisePlan } from "@/lib/api/types";
import { readableMessage } from "@/lib/query/client";
import { dayName, longDate, weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import {
  MOMENT_EARLIEST,
  MOMENT_LATEST,
  canAddReasons,
  clockLabel,
  isSealed,
  localParts,
  momentTimeOk,
  momentsInOrder,
  noteRows,
  planCard,
  reasonCount,
  surpriseStatus,
  type NoteRow,
} from "./derive";
import { useAddSurprise, useChangeSurprise, useRemoveSurprise } from "./hooks";
import { PlanPhotos } from "./plan-photos";
import { BirthdaySection, SectionHeading } from "./sections";

/*
 * The writer's plan for the partner's birthday week. A working page, so it
 * is quieter than the day: rows ruled off on the linen, the words someone
 * wrote in Fraunces on a softer paper, and plum only where something can be
 * written. Every sheet says plainly when its words will open, since that is
 * what the person writing most wants to be sure of.
 */

const NOTE_MAX = 600;
const REASON_MAX = 280;
const MOMENTS_MAX = 8;
const REASONS_MAX = 60;

/** Suggestions for a moment, one per opening of the sheet; never typed in for them. */
const MOMENT_IDEAS = [
  "Look in the drawer by the bed.",
  "Dinner is booked for 7:30. Wear something you love.",
  "Call me. I want to sing to you.",
];

/** The entry to the plan, on Home and the birthday page, in the days before. */
export function PlanRow({
  plan,
  todayIso,
  className,
}: {
  plan: SurprisePlan | null | undefined;
  todayIso: string;
  className?: string;
}) {
  const card = planCard(plan, todayIso);
  if (!card) return null;
  return (
    <Link
      href={routes.birthdayPlan}
      className={cx(
        "press pebble flex items-center gap-4 px-5 py-4 text-ink no-underline",
        className,
      )}
    >
      <Icon name="gift" size={22} className="shrink-0 text-plum" />
      <span className="flex grow flex-col">
        <span className="text-[16px] font-semibold">{card.title}</span>
        <span className="text-support text-stone">{card.sub}</span>
      </span>
      <Icon name="right" size={18} className="text-stone" />
    </Link>
  );
}

/** The writer's way back to the plan on the day itself, to see what has opened. */
export function PlanOnTheDay({
  plan,
  className,
}: {
  plan: SurprisePlan | null | undefined;
  className?: string;
}) {
  if (!plan) return null;
  const n = plan.notes.length + plan.moments.length + plan.reasons.length;
  if (n === 0 && !plan.writable) return null;
  return (
    <Link
      href={routes.birthdayPlan}
      className={cx(
        "press pebble flex items-center gap-4 px-5 py-4 text-ink no-underline",
        className,
      )}
    >
      <Icon name="gift" size={22} className="shrink-0 text-plum" />
      <span className="flex grow flex-col">
        <span className="text-[16px] font-semibold">Your surprises for {plan.first_name}</span>
        <span className="text-support text-stone">
          {n > 0
            ? "See what has opened, or add a moment for later"
            : "Add a moment for later today"}
        </span>
      </span>
      <Icon name="right" size={18} className="text-stone" />
    </Link>
  );
}

/** The page's header: whose week it is, and the promise that nothing shows early. */
export function PlanHeader({ plan }: { plan: SurprisePlan }) {
  const first = plan.first_name;
  return (
    <section className="pt-[min(46vw,236px)] md:max-w-[440px] md:pt-12">
      <p className="m-0 text-[12px] font-semibold uppercase tracking-[0.2em] text-ink">
        {weekdayDate(plan.birthday)}
      </p>
      <h1 className="m-0 mt-3 font-text text-[40px] font-normal leading-[1.05] tracking-[-0.02em] text-ink [overflow-wrap:anywhere] md:text-[48px]">
        {first}&rsquo;s birthday week
      </h1>
      <p className="m-0 mt-4 font-text text-[19px] italic leading-[1.45] text-stone">
        Little things that open on their own. {first} sees nothing until each one opens.
      </p>
    </section>
  );
}

type Editing = { kind: "note"; row: NoteRow } | { kind: "moment"; item: SurpriseItem | null };

/** Everything planned, in the order it is written: the mornings, the day, the photographs, the reasons. */
export function PlanWeek({
  plan,
  timezone,
  todayIso,
}: {
  plan: SurprisePlan;
  timezone: string;
  todayIso: string;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const now = new Date();
  const rows = noteRows(plan, timezone, now);
  const moments = momentsInOrder(plan);
  const first = plan.first_name;
  const close = () => setEditing(null);

  return (
    <>
      {rows.length > 0 ? (
        <BirthdaySection id="mornings">
          <SectionHeading
            kicker="Notes"
            sub={`A few lines for ${first} to wake up to, in the week before.`}
          >
            Each morning
          </SectionHeading>
          <ol className="m-0 flex list-none flex-col border-b border-line p-0">
            {rows.map((row) => (
              <li key={row.on} className="border-t border-line">
                <MorningRow
                  row={row}
                  timezone={timezone}
                  onEdit={() => setEditing({ kind: "note", row })}
                />
              </li>
            ))}
          </ol>
        </BirthdaySection>
      ) : null}

      {moments.length > 0 || plan.writable ? (
        <BirthdaySection id="the-day">
          <SectionHeading
            kicker={weekdayDate(plan.birthday)}
            sub="Moments that open at a time you choose, through the day."
          >
            On the day
          </SectionHeading>
          {moments.length > 0 ? (
            <ol className="m-0 mb-5 flex list-none flex-col border-b border-line p-0">
              {moments.map((m) => (
                <li key={m.id} className="border-t border-line">
                  <MomentRow
                    item={m}
                    timezone={timezone}
                    editable={plan.writable && isSealed(m, now)}
                    status={surpriseStatus(m, timezone, now)}
                    onEdit={() => setEditing({ kind: "moment", item: m })}
                  />
                </li>
              ))}
            </ol>
          ) : null}
          {!plan.writable ? null : moments.length >= MOMENTS_MAX ? (
            <Para size="support">That&rsquo;s eight, as many as one day can hold.</Para>
          ) : (
            <Button
              variant="secondary"
              icon="plus"
              onClick={() => setEditing({ kind: "moment", item: null })}
            >
              Add a moment
            </Button>
          )}
        </BirthdaySection>
      ) : null}

      {plan.writable ? <PlanPhotos plan={plan} todayIso={todayIso} /> : null}

      <Reasons plan={plan} todayIso={todayIso} />

      {editing?.kind === "note" ? (
        <NoteSheet
          key={editing.row.on}
          row={editing.row}
          first={first}
          timezone={timezone}
          onClose={close}
        />
      ) : null}
      {editing?.kind === "moment" ? (
        <MomentSheet
          key={editing.item?.id ?? "new"}
          plan={plan}
          item={editing.item}
          timezone={timezone}
          idea={MOMENT_IDEAS[plan.moments.length % MOMENT_IDEAS.length]}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function MorningRow({
  row,
  timezone,
  onEdit,
}: {
  row: NoteRow;
  timezone: string;
  onEdit: () => void;
}) {
  const opens = row.note ? clockLabel(row.note.opens_at, timezone) : "7:00 am";
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[16px] font-semibold text-ink">{weekdayDate(row.on)}</span>
        {row.status ? <span className="shrink-0 text-[13px] text-stone">{row.status}</span> : null}
      </span>
      <span className="text-support text-stone">Opens {opens}</span>
      {row.note ? (
        // The paper carries the padding; the clamp sits inside it, so no cut line
        // shows through the padding below the ellipsis.
        <span className="mt-3 block rounded-[14px] bg-paper px-4 py-3">
          <span className="line-clamp-4 whitespace-pre-wrap font-text text-[17px] leading-[1.55] text-ink">
            {row.note.text}
          </span>
        </span>
      ) : (
        <span className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-semibold text-plum">
          <Icon name="pencil" size={16} /> Write a note
        </span>
      )}
    </>
  );
  return row.editable ? (
    <button
      type="button"
      onClick={onEdit}
      aria-label={
        row.note
          ? `Change the note for ${weekdayDate(row.on)}`
          : `Write a note for ${weekdayDate(row.on)}`
      }
      className="press flex w-full flex-col py-4 text-left"
    >
      {body}
    </button>
  ) : (
    <div className="flex flex-col py-4">{body}</div>
  );
}

function MomentRow({
  item,
  timezone,
  editable,
  status,
  onEdit,
}: {
  item: SurpriseItem;
  timezone: string;
  editable: boolean;
  status: string;
  onEdit: () => void;
}) {
  const time = clockLabel(item.opens_at, timezone);
  const body = (
    <>
      <span className="lining w-[78px] shrink-0 pt-0.5 font-text text-[19px] leading-[1.3] text-ink">
        {time}
      </span>
      <span className="flex min-w-0 grow flex-col">
        <span className="line-clamp-3 whitespace-pre-wrap font-text text-[17px] leading-[1.55] text-ink">
          {item.text}
        </span>
        <span className="mt-1 text-[13px] text-stone">{status}</span>
      </span>
      {editable ? <Icon name="pencil" size={16} className="mt-1 shrink-0 text-stone" /> : null}
    </>
  );
  return editable ? (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Change the moment at ${time}`}
      className="press flex w-full items-start gap-4 py-4 text-left"
    >
      {body}
    </button>
  ) : (
    <div className="flex items-start gap-4 py-4">{body}</div>
  );
}

/** The writing surface of a sheet: the app's own card, so the words read in either theme. */
function Paper({
  label,
  value,
  onChange,
  placeholder,
  error,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  error: string | null;
  max: number;
}) {
  return (
    <div>
      <div className="pebble px-5 pb-4 pt-5">
        <BareTextarea
          label={label}
          hideLabel
          autoFocus
          value={value}
          maxLength={max}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          error={error ?? undefined}
          className="min-h-[148px] text-[18px] leading-[1.65]"
        />
      </div>
      {value.length > max - 100 ? (
        <p className="m-0 mt-2 text-right text-support text-stone">
          {max - value.length} characters left
        </p>
      ) : null}
    </div>
  );
}

/** Writing a morning's note, or changing or removing one still sealed. */
function NoteSheet({
  row,
  first,
  timezone,
  onClose,
}: {
  row: NoteRow;
  first: string;
  timezone: string;
  onClose: () => void;
}) {
  const kept = row.note?.text ?? "";
  const [text, setText] = useState(kept);
  const [error, setError] = useState<string | null>(null);
  const add = useAddSurprise();
  const change = useChangeSurprise();
  const remove = useRemoveSurprise();
  const opens = row.note ? clockLabel(row.note.opens_at, timezone) : "7:00 am";
  const fail = (e: unknown) => setError(readableMessage(e));
  const done = { onSuccess: onClose, onQueued: onClose, onError: fail };

  const save = () => {
    const t = text.trim();
    if (!t) {
      setError("Write a line or two first.");
      return;
    }
    setError(null);
    if (row.note) change.mutate({ id: row.note.id, text: t }, done);
    else add.mutate({ kind: "note", on: row.on, text: t }, done);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${dayName(row.on)} morning`}
      labelledBy="birthday-plan-note-h"
      dirty={text.trim() !== kept.trim()}
    >
      <Para size="support" className="-mt-2">
        {longDate(row.on)}. It opens at {opens}, and {first} won&rsquo;t see it, or know it&rsquo;s
        there, until then.
      </Para>
      <Paper
        label={`Your note for ${dayName(row.on)} morning`}
        value={text}
        onChange={setText}
        placeholder={`Something for ${first} to wake up to.`}
        error={error}
        max={NOTE_MAX}
      />
      <div className="flex flex-col gap-1 pb-2">
        <Button onClick={save} loading={add.isPending || change.isPending}>
          Seal it
        </Button>
        {row.note ? (
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => row.note && remove.mutate(row.note.id, done)}
          >
            Remove this note
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}

/** Adding a moment for the day, or changing its time and words while it is sealed. */
function MomentSheet({
  plan,
  item,
  timezone,
  idea,
  onClose,
}: {
  plan: SurprisePlan;
  item: SurpriseItem | null;
  timezone: string;
  idea: string;
  onClose: () => void;
}) {
  const keptAt = item ? localParts(item.opens_at, timezone).clock : "19:00";
  const kept = item?.text ?? "";
  const [at, setAt] = useState(keptAt);
  const [text, setText] = useState(kept);
  const [error, setError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const add = useAddSurprise();
  const change = useChangeSurprise();
  const remove = useRemoveSurprise();
  const first = plan.first_name;
  const fail = (e: unknown) => setError(readableMessage(e));
  const done = { onSuccess: onClose, onQueued: onClose, onError: fail };

  const save = () => {
    const t = text.trim();
    const okTime = momentTimeOk(at);
    setTimeError(okTime ? null : "Choose a time between 7 am and 11 pm.");
    setError(t ? null : "Write what they’ll find.");
    if (!okTime || !t) return;
    if (item) change.mutate({ id: item.id, text: t, at }, done);
    else add.mutate({ kind: "moment", at, text: t }, done);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? "Your moment" : "Add a moment"}
      labelledBy="birthday-plan-moment-h"
      dirty={text.trim() !== kept.trim() || at !== keptAt}
    >
      <Para size="support" className="-mt-2">
        On {weekdayDate(plan.birthday)}. It opens at the time you choose, and {first} sees nothing
        of it before then.
      </Para>
      <Field
        label="When it opens"
        type="time"
        name="moment-time"
        min={MOMENT_EARLIEST}
        max={MOMENT_LATEST}
        value={at}
        onChange={(e) => setAt(e.target.value)}
        hint="Between 7 am and 11 pm"
        error={timeError ?? undefined}
      />
      <Paper
        label="What they’ll find"
        value={text}
        onChange={setText}
        placeholder={idea}
        error={error}
        max={NOTE_MAX}
      />
      <div className="flex flex-col gap-1 pb-2">
        <Button onClick={save} loading={add.isPending || change.isPending}>
          {item ? "Keep it" : "Seal it"}
        </Button>
        {item ? (
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => remove.mutate(item.id, done)}
          >
            Remove this moment
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}

/**
 * Reasons: short lines, added one at a time, all opening at midnight on the
 * day. The counter is a soft goal (one for every year), never a target.
 */
function Reasons({ plan, todayIso }: { plan: SurprisePlan; todayIso: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useAddSurprise();
  const remove = useRemoveSurprise();
  const open = canAddReasons(plan, todayIso);
  const n = plan.reasons.length;
  const { count, sub } = reasonCount(n, plan.turning);
  if (!open && n === 0) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) {
      setError("Write a reason first.");
      return;
    }
    setError(null);
    const clear = () => setText("");
    add.mutate(
      { kind: "reason", text: t },
      { onSuccess: clear, onQueued: clear, onError: (err) => setError(readableMessage(err)) },
    );
  };

  return (
    <BirthdaySection id="reasons">
      <SectionHeading
        kicker="Reasons"
        sub={
          open
            ? "Short ones. They all open at midnight on the day."
            : "They opened at midnight. They’re theirs now."
        }
      >
        Why you love {plan.first_name}
      </SectionHeading>

      <div className="mb-5 flex items-baseline justify-between gap-3">
        <span className="lining font-text text-[28px] font-light leading-none text-ink">
          {count}
        </span>
        <span className="text-right text-support text-stone">{sub}</span>
      </div>

      {n > 0 ? (
        <ol className="m-0 flex list-none flex-col border-b border-line p-0">
          {plan.reasons.map((r) => {
            const removing = remove.isPending && remove.variables === r.id;
            return (
              <li
                key={r.id}
                className={cx(
                  "flex items-start gap-3 border-t border-line py-3.5",
                  removing && "opacity-50",
                )}
              >
                <span className="grow whitespace-pre-wrap font-text text-[17px] leading-[1.55] text-ink">
                  {r.text}
                </span>
                {open && isSealed(r, new Date()) ? (
                  <button
                    type="button"
                    aria-label="Remove this reason"
                    disabled={removing}
                    onClick={() =>
                      remove.mutate(r.id, { onError: (err) => setError(readableMessage(err)) })
                    }
                    className="press -mr-2 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center text-stone"
                  >
                    {removing ? <Spinner /> : <Icon name="x" size={18} />}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}

      {open && n < REASONS_MAX ? (
        <form onSubmit={submit} className="mt-5 flex items-start gap-2">
          <div className="min-w-0 grow">
            <Field
              label={n === 0 ? "A reason" : "Another reason"}
              name="reason"
              value={text}
              maxLength={REASON_MAX}
              placeholder="The way you…"
              autoComplete="off"
              enterKeyHint="done"
              onChange={(e) => setText(e.target.value)}
              error={error ?? undefined}
            />
          </div>
          <button
            type="submit"
            data-variant="primary"
            disabled={add.isPending}
            className="press mt-[29px] inline-flex h-[52px] shrink-0 items-center justify-center rounded-btn bg-plum px-5 text-[16px] font-bold text-surface disabled:bg-faint disabled:text-stone"
          >
            {add.isPending ? <Spinner light /> : "Add"}
          </button>
        </form>
      ) : open ? (
        <Para size="support" className="mt-5">
          That&rsquo;s sixty. Every one of them opens on the day.
        </Para>
      ) : error ? (
        <Para size="support" className="mt-3 text-red">
          {error}
        </Para>
      ) : null}
    </BirthdaySection>
  );
}

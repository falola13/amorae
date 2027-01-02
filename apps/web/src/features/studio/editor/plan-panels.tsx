"use client";

import { useState } from "react";

import { Segmented, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { useEvent, useEvents } from "@/features/together/hooks";
import { isApiError } from "@/lib/api/errors";
import type { Event } from "@/lib/api/types";
import { longDateYear, time12, timeAgo } from "@/lib/dates";
import { readableMessage } from "@/lib/query/client";
import { notify } from "@/lib/store/toast";
import { ZONES, zoneLabel } from "@/lib/timezones";
import { studioApi, type LinkMode } from "../api";
import { useCheckpoint, useLinkEvent, useRestore, useUnlinkEvent, useVersions } from "../hooks";
import { CUSTOM_OCCASION, limits } from "../registry";
import type { Anchor, StudioDocument } from "../schemas";
import * as c from "./commands";
import { ClockProblem } from "./build-panels";
import { useEditing } from "./context";
import { Group, Line, Note, Pick, Small } from "./controls";
import { Frame, nameOf, whenOf } from "./frame";

export const INDEPENDENT =
  "Changing or deleting the calendar event won’t change this surprise. Manage delivery in Studio.";

export const zoneOptions = (...own: string[]) =>
  [...new Set([...own, ...ZONES])].map((z) => ({ value: z, label: zoneLabel(z) }));

/** Each chapter's old day and new one, before anything moves. */
function Moves({ from, to }: { from: StudioDocument; to: StudioDocument }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {c.inOrder(from.releases).map((r) => {
        const next = to.releases.find((x) => x.id === r.id);
        if (!next) return null;
        return (
          <li key={r.id} className="flex flex-col border-b border-line py-2 last:border-b-0">
            {r.label && <span className="text-[15px] font-semibold">{nameOf(r)}</span>}
            <span className="text-support text-stone">
              {whenOf(r) === whenOf(next)
                ? `${whenOf(r)}, same as before`
                : `${whenOf(r)} becomes ${whenOf(next)}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// --- title and dates ---

export function DetailsPanel() {
  const { doc, run, snap, partner, show } = useEditing();
  const frozen = snap.draft.discovered;
  const [date, setDate] = useState(doc.event_date);
  const [time, setTime] = useState(doc.final_local_time);
  const [zone, setZone] = useState(doc.timezone);
  const moving = date !== doc.event_date || time !== doc.final_local_time || zone !== doc.timezone;
  const moved = moving ? c.rebase(doc, date, zone, time) : doc;
  const counting = doc.discovery.mode === "countdown";
  return (
    <Frame title="Title and dates">
      <Group>
        <Line
          label="Title"
          value={doc.title}
          max={limits.title}
          hint={`Only for you. ${partner} never sees it.`}
          onChange={(title) => run((d) => ({ ...d, title }), "title")}
        />
        {doc.occasion === CUSTOM_OCCASION && (
          <Line
            label="What the occasion is"
            value={doc.occasion_label ?? ""}
            max={limits.title}
            onChange={(v) => run((d) => ({ ...d, occasion_label: v || undefined }), "occasion")}
          />
        )}
      </Group>
      <Group title="The day">
        {frozen ? (
          <Note>
            {partner} already knows about this, so the day, the time and the countdown are fixed:{" "}
            {longDateYear(doc.event_date)}, {time12(doc.final_local_time)},{" "}
            {zoneLabel(doc.timezone)}. To use another day, duplicate it.
          </Note>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Line label="Day" type="date" value={date} onChange={(v) => v && setDate(v)} />
              <Line
                label="Final moment"
                type="time"
                value={time}
                onChange={(v) => v && setTime(v)}
              />
            </div>
            <Pick
              label="Time zone"
              value={zone}
              options={zoneOptions(doc.timezone)}
              onChange={setZone}
            />
            <ClockProblem
              date={doc.event_date}
              time={doc.final_local_time}
              zone={doc.timezone}
              offset={doc.final_utc_offset_minutes}
              onOffset={(o) => run((d) => ({ ...d, final_utc_offset_minutes: o }))}
            />
            {moving && (
              <div className="flex flex-col gap-3 rounded-input bg-paper p-4">
                <p className="m-0 font-semibold">
                  {doc.releases.length ? "Every chapter moves with it" : "Move the day?"}
                </p>
                {doc.releases.length > 0 && <Moves from={doc} to={moved} />}
                <div className="flex flex-wrap gap-2">
                  <Small tone="filled" onClick={() => run((d) => c.rebase(d, date, zone, time))}>
                    Use the new day
                  </Small>
                  <Small
                    onClick={() => {
                      setDate(doc.event_date);
                      setTime(doc.final_local_time);
                      setZone(doc.timezone);
                    }}
                  >
                    Keep the old one
                  </Small>
                </div>
              </div>
            )}
          </>
        )}
      </Group>
      {!frozen && (
        <Group title={`When ${partner} finds out`}>
          <Segmented
            label="When they find out"
            value={doc.discovery.mode}
            options={[
              { value: "first_release", label: "First chapter" },
              { value: "countdown", label: "A countdown" },
            ]}
            onChange={(mode) =>
              run((d) => ({
                ...d,
                discovery:
                  mode === "countdown"
                    ? { mode, teaser_title: d.discovery.teaser_title }
                    : { mode },
                countdown_days:
                  mode === "countdown" && d.countdown_days === 0 ? 7 : d.countdown_days,
              }))
            }
          />
          {counting ? (
            <>
              <Line
                label="Words above the countdown"
                placeholder="Something is coming"
                value={doc.discovery.teaser_title ?? ""}
                max={limits.title}
                hint={`${partner} sees these words and the date. Nothing else.`}
                onChange={(v) =>
                  run(
                    (d) => ({ ...d, discovery: { ...d.discovery, teaser_title: v || undefined } }),
                    "teaser",
                  )
                }
              />
              <Pick
                label="Starts"
                value={String(doc.countdown_days)}
                options={[...new Set([0, 1, 3, 7, 14, 30, 60, 100, 365, doc.countdown_days])]
                  .filter((n) => n <= limits.countdown_days)
                  .sort((a, b) => a - b)
                  .map((n) => ({
                    value: String(n),
                    label: n === 0 ? "On the day" : n === 1 ? "The day before" : `${n} days before`,
                  }))}
                onChange={(v) => run((d) => ({ ...d, countdown_days: Number(v) }))}
              />
            </>
          ) : (
            <Note>{partner} sees no sign of this until the first chapter opens.</Note>
          )}
        </Group>
      )}
      <div>
        <Small icon="calendar" onClick={() => show({ on: "event" })}>
          {snap.draft.source ? "The linked calendar event" : "Link a calendar event"}
        </Small>
      </div>
    </Frame>
  );
}

// --- a calendar event ---

const anchorWords = (a: Anchor) =>
  `${longDateYear(a.date)}${a.start_time ? `, ${time12(a.start_time)}` : ", no time set"}`;

/** Saves what's on screen, links, and takes the answer. Shared by every way of linking. */
function useLinking() {
  const { session } = useEditing();
  const link = useLinkEvent();
  const unlink = useUnlinkEvent();
  const refused = async (e: unknown) => {
    notify(readableMessage(e));
    // The event moved while they were deciding: show what it says now.
    if (isApiError(e) && e.code === "studio_source_changed") {
      const { draft } = session.getSnapshot();
      session.accept(await studioApi.get(draft.id).catch(() => draft));
    }
  };
  const start = async (
    event: string,
    anchor: Anchor,
    mode: LinkMode,
    time: string,
    then: () => void,
  ) => {
    if (!(await session.flush())) return notify("Save your changes first, then link it.");
    const { draft, document } = session.getSnapshot();
    link.mutate(
      {
        id: draft.id,
        revision: draft.revision,
        event,
        anchor,
        mode,
        document:
          mode === "use_event_time"
            ? c.rebase(document, anchor.date, anchor.timezone, anchor.start_time || time)
            : document,
      },
      {
        onSuccess: (d) => {
          // Keeping my dates changes nothing there would be to undo.
          if (mode === "use_event_time") session.adopt(d);
          else session.accept(d);
          then();
        },
        onError: (e) => void refused(e),
      },
    );
  };
  const stop = async () => {
    if (!(await session.flush())) return notify("Save your changes first, then unlink it.");
    const { draft } = session.getSnapshot();
    unlink.mutate(
      { id: draft.id, revision: draft.revision },
      { onSuccess: (d) => session.accept(d), onError: (e) => void refused(e) },
    );
  };
  return { start, stop, busy: link.isPending || unlink.isPending };
}

/** One event's date against this experience's, and the choice between them. */
function DateReview({
  event,
  anchor,
  title,
  onDone,
  onCancel,
}: {
  event: string;
  anchor: Anchor;
  title?: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { doc, snap } = useEditing();
  const { start, busy } = useLinking();
  const frozen = snap.draft.discovered;
  const [mode, setMode] = useState<LinkMode>("keep_schedule");
  const [time, setTime] = useState("00:00");
  const next = c.rebase(doc, anchor.date, anchor.timezone, anchor.start_time || time);
  return (
    <Group title={title}>
      <p className="m-0 text-body">
        {anchorWords(anchor)}
        <span className="block text-support text-stone">{zoneLabel(anchor.timezone)}</span>
      </p>
      {frozen ? (
        <Note>This has already been seen, so its own dates stay whatever the event does.</Note>
      ) : (
        <Segmented
          label="Which dates"
          value={mode}
          options={[
            { value: "keep_schedule", label: "Keep my schedule" },
            { value: "use_event_time", label: "Use event time" },
          ]}
          onChange={setMode}
        />
      )}
      {mode === "use_event_time" && (
        <>
          {!anchor.start_time && (
            <Line
              label="The event has no time. Open at"
              type="time"
              value={time}
              hint="Midnight is the start of that day."
              onChange={(v) => v && setTime(v)}
            />
          )}
          {doc.releases.length > 0 && <Moves from={doc} to={next} />}
        </>
      )}
      <Note>{INDEPENDENT}</Note>
      <div className="flex flex-wrap gap-2">
        <Small
          tone="filled"
          disabled={busy}
          onClick={() => void start(event, anchor, mode, time, onDone)}
        >
          {mode === "use_event_time" ? "Use these dates" : "Keep my dates"}
        </Small>
        {onCancel && <Small onClick={onCancel}>Choose another</Small>}
      </div>
    </Group>
  );
}

export function EventPanel() {
  const { snap, show, partner } = useEditing();
  const { stop, busy } = useLinking();
  const [choosing, setChoosing] = useState(false);
  const source = snap.draft.source;
  const back = () => show({ on: "details" });
  if (!source || choosing)
    return (
      <Frame title="Link an event" onBack={source ? () => setChoosing(false) : back}>
        <EventPicker onDone={() => setChoosing(false)} />
        <Note>Linking is private. {partner} isn’t told, and nothing on the event shows it.</Note>
      </Frame>
    );
  return (
    <Frame title="Calendar event" onBack={back}>
      {source.status === "changed" && source.event_id && source.current_anchor ? (
        <>
          <Note tone="amber">
            The event has changed since you last looked. It was {anchorWords(source.last_reviewed)}.
            Nothing here has moved.
          </Note>
          <DateReview
            key={JSON.stringify(source.current_anchor)}
            event={source.event_id}
            anchor={source.current_anchor}
            title="It is now"
            onDone={() => notify("Done")}
          />
        </>
      ) : source.status === "removed" ? (
        <Note tone="amber">
          The event isn’t on the calendar any more. This keeps its own dates and will still open
          unless you stop it.
        </Note>
      ) : (
        <Group>
          {source.event_id && <EventTitle id={source.event_id} />}
          <p className="m-0 text-body">{anchorWords(source.last_reviewed)}</p>
          {source.status === "unavailable" && (
            <Note>The calendar couldn’t be checked just now. Your dates here are safe.</Note>
          )}
          <Note>{INDEPENDENT}</Note>
        </Group>
      )}
      <div className="flex flex-wrap gap-2">
        <Small onClick={() => setChoosing(true)}>Link another</Small>
        <Small disabled={busy} onClick={() => void stop()}>
          Unlink
        </Small>
      </div>
    </Frame>
  );
}

function EventTitle({ id }: { id: string }) {
  const event = useEvent(id).data;
  return event ? <p className="m-0 text-[18px] font-semibold">{event.title}</p> : null;
}

function EventPicker({ onDone }: { onDone: () => void }) {
  const events = useEvents();
  const zone = useCouple().data?.timezone;
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<Event | null>(null);
  if (picked && zone)
    return (
      <DateReview
        event={picked.id}
        anchor={{
          date: picked.date,
          timezone: zone,
          ...(picked.start_time && { start_time: picked.start_time }),
        }}
        title={picked.title}
        onDone={onDone}
        onCancel={() => setPicked(null)}
      />
    );
  return (
    <QueryState queries={[events]} loading={<Skeleton lines={4} />}>
      {(all) => {
        const words = find.trim().toLowerCase();
        const shown = all
          .filter((e) => e.title.toLowerCase().includes(words))
          .sort((a, b) => b.date.localeCompare(a.date));
        return (
          <Group>
            {all.length > 6 && <Line label="Find an event" value={find} onChange={setFind} />}
            <div className="flex flex-col">
              {shown.slice(0, 30).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setPicked(e)}
                  className="press flex min-h-14 flex-col justify-center border-b border-line text-left last:border-b-0"
                >
                  <span className="font-semibold">{e.title}</span>
                  <span className="text-support text-stone">
                    {longDateYear(e.date)}
                    {e.start_time && `, ${time12(e.start_time)}`}
                  </span>
                </button>
              ))}
            </div>
            {shown.length === 0 && (
              <Note>{all.length ? "No event by that name." : "There are no events yet."}</Note>
            )}
          </Group>
        );
      }}
    </QueryState>
  );
}

// --- earlier versions ---

export function VersionsPanel() {
  const { session, snap, show } = useEditing();
  const versions = useVersions(snap.draft.id);
  const keep = useCheckpoint();
  const restore = useRestore();
  const [asking, setAsking] = useState<string | null>(null);
  const failed = (e: unknown) => notify(readableMessage(e));
  return (
    <Frame title="Saved versions" onBack={() => show({ on: "more" })}>
      <div className="flex flex-col gap-3">
        <div>
          <Small
            icon="bookmark"
            disabled={keep.isPending}
            onClick={async () => {
              if (!(await session.flush())) return notify("That didn’t save. Try again.");
              const { draft } = session.getSnapshot();
              keep.mutate(
                { id: draft.id, revision: draft.revision },
                { onSuccess: () => notify("This version is kept"), onError: failed },
              );
            }}
          >
            Keep this version
          </Small>
        </div>
        <Note>Your changes save as you go. Keep a version before trying something bold.</Note>
      </div>
      <QueryState queries={[versions]} loading={<Skeleton lines={3} />}>
        {(list) =>
          list.length === 0 ? (
            <Note>None kept yet.</Note>
          ) : (
            <div className="flex flex-col">
              {list.map((v) => (
                <div
                  key={v.id}
                  className="flex min-h-16 flex-wrap items-center gap-2 border-b border-line py-2 last:border-b-0"
                >
                  <span className="flex min-w-0 grow basis-40 flex-col">
                    <span className="truncate font-semibold">{v.title}</span>
                    <span className="text-support text-stone">
                      {v.kind === "published" ? "Scheduled" : "Kept"} {timeAgo(v.created_at)}
                    </span>
                  </span>
                  {asking === v.id ? (
                    <span className="flex gap-2">
                      <Small
                        tone="filled"
                        disabled={restore.isPending}
                        onClick={async () => {
                          if (!(await session.flush()))
                            return notify("Save your changes first, then go back.");
                          const { draft } = session.getSnapshot();
                          restore.mutate(
                            { id: draft.id, revision: draft.revision, version: v.id },
                            {
                              onSuccess: (d) => {
                                session.adopt(d);
                                setAsking(null);
                                notify("Brought back. Undo returns to where you were.");
                              },
                              onError: failed,
                            },
                          );
                        }}
                      >
                        Go back to it
                      </Small>
                      <Small onClick={() => setAsking(null)}>No</Small>
                    </span>
                  ) : (
                    <Small onClick={() => setAsking(v.id)}>Restore</Small>
                  )}
                </div>
              ))}
            </div>
          )
        }
      </QueryState>
      <Note>
        Going back changes your draft only. Anything already scheduled stays until you schedule
        again.
      </Note>
    </Frame>
  );
}

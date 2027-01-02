"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { Icon } from "@/components/icons";
import { Button, cx, LinkButton, Para, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { longDateYear, time12 } from "@/lib/dates";
import { readableMessage } from "@/lib/query/client";
import { keys } from "@/lib/query/keys";
import { useOnline } from "@/lib/query/offline";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { zoneLabel } from "@/lib/timezones";
import { studioApi } from "../api";
import { photosOf } from "../blocks/content";
import samples from "../contract/atelier.json";
import { usePublish } from "../hooks";
import { reactionWords } from "../renderer/experience";
import { wallAt } from "../schedule";
import type { Issue, Release, Review } from "../schemas";
import * as c from "./commands";
import { useEditing } from "./context";
import { Group, Note, Small } from "./controls";
import { Frame, nameOf, whenOf } from "./frame";
import { INDEPENDENT } from "./plan-panels";
import { KIND_NAMES } from "./words";

/** What they sent back, chapter by chapter. */
function Said() {
  const { doc, snap, partner } = useEditing();
  const answered = doc.releases.filter((r) => snap.draft.reactions[r.id]);
  if (answered.length === 0) return null;
  return (
    <Group title={`What ${partner} said`}>
      <ul className="m-0 flex list-none flex-col p-0">
        {answered.map((r) => (
          <li key={r.id} className="border-b border-line py-3 last:border-b-0">
            <span className="block text-body">“{reactionWords(snap.draft.reactions[r.id])}”</span>
            <span className="block text-support text-muted">{nameOf(r)}</span>
          </li>
        ))}
      </ul>
    </Group>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The last look before anything is sent: what, when, and what's still missing. */
export function ReviewPanel() {
  const { session, snap } = useEditing();
  const online = useOnline();
  const [done, setDone] = useState<{ now: boolean } | null>(null);
  const { id, revision } = snap.draft;
  const settled = snap.save === "saved";
  // The server reviews what it has, so what's on screen goes first.
  useEffect(() => void session.flush(), [session]);
  const review = useQuery({
    queryKey: [...keys.studioOwn, "review", id, revision],
    queryFn: () => studioApi.validate(id, revision),
    enabled: settled && online,
    staleTime: 0,
    gcTime: 0,
  });
  if (done) return <Sent now={done.now} />;
  return (
    <Frame title="Review">
      {!settled && snap.save !== "saving" && snap.save !== "waiting" ? (
        <Note tone="amber">
          Your last changes haven’t saved, so this can’t be scheduled yet.
          <span>
            <Small onClick={session.retry}>Try again</Small>
          </span>
        </Note>
      ) : (
        <QueryState queries={[review]} loading={<Skeleton lines={5} />}>
          {(r) => <Checked review={r} busy={!settled} onSent={(now) => setDone({ now })} />}
        </QueryState>
      )}
    </Frame>
  );
}

function Checked({
  review,
  busy,
  onSent,
}: {
  review: Review;
  busy: boolean;
  onSent: (now: boolean) => void;
}) {
  const { session, snap, doc, run, show, opened, partner } = useEditing();
  const publish = usePublish();
  const online = useOnline();
  const { draft } = snap;
  const chapters = c.inOrder(doc.releases);
  const waiting = chapters.filter((r) => !opened.has(r.id));
  const [confirmedRevision, setConfirmedRevision] = useState<number>();
  const pending = new Set(waiting.flatMap((r) => r.block_ids));
  const hasSample = doc.blocks.some((block) => {
    if (!pending.has(block.id)) return false;
    return Object.values(samples).some((sample) => {
      if (block.kind === "hero") return block.props.title === sample.title;
      if (block.kind === "final") return block.props.message === sample.end;
      if (block.kind !== "letter") return false;
      const paragraphs = block.props.paragraphs;
      return sample.letter.split("\n\n").some((paragraph) => paragraphs.includes(paragraph));
    });
  });
  const late = review.errors.flatMap((e) =>
    e.code === "in_the_past" && e.release_id ? [e.release_id] : [],
  );
  // One letter whose minute has just gone by is meant for now.
  const [openNow, setOpenNow] = useState<string[]>(() =>
    waiting.length === 1 && late.length === 1 ? late : [],
  );
  const now = openNow.filter((id) => waiting.some((r) => r.id === id));
  const allNow = waiting.length > 0 && now.length === waiting.length;
  const errors = review.errors.filter(
    (e) =>
      !(e.code === "in_the_past" && now.includes(e.release_id ?? "")) &&
      // Opening the last of it now makes now the final moment.
      !(e.code === "finale_mismatch" && allNow),
  );
  const source = draft.source;
  const undecided =
    source !== undefined && (source.status === "changed" || source.status === "removed");
  const [key] = useState(() => crypto.randomUUID());

  const when = (iso: string) => {
    const at = wallAt(Date.parse(iso), doc.timezone);
    return `${longDateYear(at.date)}, ${time12(at.time)}`;
  };
  const wasOut = new Map(draft.published_schedule.map((p) => [p.release_id, p]));
  const scheduled = draft.state === "published" || draft.state === "archived";
  const dropped = scheduled
    ? draft.published_schedule.filter((p) => !doc.releases.some((r) => r.id === p.release_id))
    : [];

  const change = (r: Release): string => {
    if (opened.has(r.id)) return "Already opened";
    if (!scheduled) return "";
    const old = wasOut.get(r.id);
    if (!old) return "New";
    return old.local_date === r.local_date && old.local_time === r.local_time
      ? "Scheduled"
      : `Was ${whenOf(old)}`;
  };
  const holds = (r: Release) => {
    const blocks = doc.blocks.filter((b) => r.block_ids.includes(b.id));
    const photos = blocks.reduce((n, b) => n + photosOf(b).length, 0);
    return [
      plural(blocks.length, "thing"),
      ...(photos ? [plural(photos, "photo")] : []),
      r.notify ? "they’ll be told" : "no notification",
    ].join(", ");
  };

  const send = () =>
    publish.mutate(
      { id: draft.id, revision: draft.revision, openNow: now, key: `${key}:${draft.revision}` },
      {
        onSuccess: async () => {
          onSent(allNow);
          // The server may have moved a chapter to this minute; take its copy.
          const latest = await studioApi.get(draft.id).catch(() => null);
          if (latest) session.accept(latest);
        },
        onError: async (e) => {
          notify(readableMessage(e));
          const latest = await studioApi.get(draft.id).catch(() => null);
          if (latest?.revision === draft.revision) session.accept(latest);
        },
      },
    );

  const atOnce =
    allNow ||
    (review.discovery_at !== null &&
      Date.parse(review.discovery_at) <= Date.parse(draft.server_now));
  const ready =
    errors.length === 0 &&
    !undecided &&
    waiting.length > 0 &&
    (!hasSample || confirmedRevision === draft.revision);
  // Once they know of it, stopping it is final.
  if (draft.state === "cancelled" && draft.discovered)
    return (
      <Note>
        You stopped this after {partner} had seen it, so nothing more can open. To carry on, use it
        again for another day from More.
      </Note>
    );
  if (scheduled && chapters.length > 0 && waiting.length === 0)
    return (
      <>
        <Para>
          {dropped.length > 0
            ? `Every chapter left here has opened. What you took out is still scheduled: to call it off, choose “Stop what hasn’t opened” in More.`
            : `Everything here has opened, and ${partner} can keep coming back to it. Add a chapter for a later day to carry it on, or use it again for another day.`}
        </Para>
        <Said />
        <div className="flex flex-wrap gap-2">
          {dropped.length === 0 && (
            <Small icon="plus" onClick={() => show({ on: "days" })}>
              Add a chapter
            </Small>
          )}
          <Small icon="more" onClick={() => show({ on: "more" })}>
            Open More
          </Small>
        </div>
      </>
    );
  return (
    <>
      {source && undecided && (
        <Note tone="amber">
          <span>
            {source.status === "removed"
              ? "The calendar event you linked has been deleted. Decide whether to keep your dates."
              : "The calendar event you linked has changed. Decide which dates to use."}
          </span>
          <span>
            <Small onClick={() => show({ on: "event" })}>Decide now</Small>
          </span>
        </Note>
      )}
      {errors.length > 0 && (
        <Group title={errors.length === 1 ? "One thing first" : `${errors.length} things first`}>
          <div className="flex flex-col">
            {errors.map((e, i) => (
              <IssueRow
                key={i}
                issue={e}
                onOpenNow={
                  e.code === "in_the_past" && e.release_id
                    ? () => setOpenNow([...now, e.release_id as string])
                    : undefined
                }
              />
            ))}
          </div>
          {errors.some((e) => e.code === "finale_mismatch") && (
            <div>
              <Small onClick={() => run(c.endAtLastChapter)}>End with the last chapter</Small>
            </div>
          )}
        </Group>
      )}
      <Said />
      <Group title={`What ${partner} will know`}>
        <dl className="m-0 flex flex-col gap-3">
          <Fact
            name={doc.discovery.mode === "countdown" ? "The countdown appears" : "First sign of it"}
          >
            {draft.discovered
              ? "It has already begun"
              : allNow
                ? "As soon as you send it"
                : atOnce
                  ? "As soon as you schedule it"
                  : review.discovery_at
                    ? when(review.discovery_at)
                    : "Not decided yet"}
          </Fact>
          {!allNow && review.final_at && <Fact name="Final moment">{when(review.final_at)}</Fact>}
          <Fact name="Time zone">{zoneLabel(doc.timezone)}</Fact>
        </dl>
        <Note>
          {!atOnce &&
            !draft.discovered &&
            `Until then ${partner} sees nothing: no card, no count and no hint. `}
          {allNow
            ? "Once it’s sent, they can open it whenever they like."
            : "A chapter that hasn’t opened is never sent to their phone."}
        </Note>
      </Group>
      <Group title={plural(chapters.length, "chapter")}>
        <div className="flex flex-col">
          {chapters.map((r) => {
            const isNow = now.includes(r.id);
            const note = change(r);
            return (
              <div key={r.id} className="flex flex-col border-b border-line py-2.5 last:border-b-0">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{nameOf(r)}</span>
                  {note && (
                    <span className="shrink-0 text-support font-semibold text-stone">{note}</span>
                  )}
                </span>
                <span className="text-support text-stone">
                  {isNow ? "Opens as soon as you send it" : whenOf(r)}. {holds(r)}.
                </span>
                {isNow && (
                  <button
                    type="button"
                    onClick={() => setOpenNow(now.filter((x) => x !== r.id))}
                    className="press min-h-11 self-start text-support font-semibold text-plum"
                  >
                    Choose a time instead
                  </button>
                )}
              </div>
            );
          })}
          {dropped.map((p) => (
            <div key={p.release_id} className="flex flex-col py-2.5">
              <span className="font-semibold">Taken out</span>
              <span className="text-support text-stone">
                {whenOf(p)} is scheduled now and won’t open once you update.
              </span>
            </div>
          ))}
        </div>
      </Group>
      {review.warnings.length > 0 && (
        <Group title="Worth a look">
          <div className="flex flex-col">
            {review.warnings.map((w, i) => (
              <IssueRow key={i} issue={w} quiet />
            ))}
          </div>
        </Group>
      )}
      {source && <Note>{INDEPENDENT}</Note>}
      {hasSample && (
        <label className="flex min-h-11 items-center gap-3 text-support">
          <input
            type="checkbox"
            checked={confirmedRevision === draft.revision}
            onChange={(event) =>
              setConfirmedRevision(event.target.checked ? draft.revision : undefined)
            }
          />
          I’ve reviewed the sample words and want to keep them.
        </label>
      )}
      <div className="flex flex-col gap-1">
        <Button loading={publish.isPending || busy} disabled={!ready || !online} onClick={send}>
          {allNow ? "Send it now" : scheduled ? "Update the schedule" : "Schedule it"}
        </Button>
        <LinkButton variant="text" href={routes.studioPreview(draft.id)}>
          Look at it first
        </LinkButton>
      </div>
    </>
  );
}

function Fact({ name, children }: { name: string; children: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-support font-semibold text-stone">{name}</dt>
      <dd className="m-0 text-[16px] font-medium">{children}</dd>
    </div>
  );
}

/** One thing to put right, and the way to it. */
function IssueRow({
  issue,
  quiet,
  onOpenNow,
}: {
  issue: Issue;
  quiet?: boolean;
  onOpenNow?: () => void;
}) {
  const { doc, show, setChapter } = useEditing();
  const block = doc.blocks.find((b) => b.id === issue.block_id);
  const release = issue.release_id
    ? doc.releases.find((r) => r.id === issue.release_id)
    : block && c.releaseOf(doc, block.id);
  const where = [release && nameOf(release), block && KIND_NAMES[block.kind].name]
    .filter(Boolean)
    .join(", ");
  const go = () => {
    if (release) setChapter(release.id);
    if (block) show({ on: "block", id: block.id });
    else if (release && issue.field === "block_ids") show({ on: "add", release: release.id });
    else if (release) show({ on: "chapter", id: release.id });
    else if (issue.field === "releases") show({ on: "days" });
    else show({ on: "details" });
  };
  return (
    <div className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={go}
        className="press flex min-h-14 w-full items-center gap-3 py-2 text-left"
      >
        <span className="flex min-w-0 grow flex-col">
          {where && <span className="text-support font-semibold text-stone">{where}</span>}
          <span className={cx("text-[15px]", !quiet && "font-medium")}>{issue.message}</span>
        </span>
        <Icon name="right" size={18} className="shrink-0 text-stone" />
      </button>
      {onOpenNow && (
        <div className="pb-3">
          <Small onClick={onOpenNow}>Open it as soon as I send</Small>
        </div>
      )}
    </div>
  );
}

function Sent({ now }: { now: boolean }) {
  const { snap, doc, partner } = useEditing();
  const at = snap.draft.discovery_at && wallAt(Date.parse(snap.draft.discovery_at), doc.timezone);
  return (
    <Frame title={now ? "It’s with them" : "It’s scheduled"}>
      <p className="m-0 text-body" role="status">
        {now
          ? `${partner} can open it now.`
          : at && !snap.draft.discovered
            ? `${partner} will first see something on ${longDateYear(at.date)} at ${time12(at.time)}. Until then, it’s only yours.`
            : `${partner} can see it has begun. Each chapter opens at its own time.`}
      </p>
      {!now && (
        <Note>
          You can keep changing anything that hasn’t opened. Schedule again for the changes to
          count.
        </Note>
      )}
      <div className="flex flex-col gap-1">
        <LinkButton href={routes.studio}>Done</LinkButton>
        <LinkButton variant="text" href={routes.studioPreview(snap.draft.id)}>
          See what they’ll see
        </LinkButton>
      </div>
    </Frame>
  );
}

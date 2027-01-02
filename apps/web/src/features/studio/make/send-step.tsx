"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { Button, LinkButton, Para, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { longDateYear, time12, weekdayDate } from "@/lib/dates";
import { useCouple } from "@/features/couple/hooks";
import { readableMessage } from "@/lib/query/client";
import { keys } from "@/lib/query/keys";
import { useOnline } from "@/lib/query/offline";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { studioApi } from "../api";
import * as c from "../editor/commands";
import { useEditing } from "../editor/context";
import { Note, Small } from "../editor/controls";
import { usePublish } from "../hooks";
import { chapterOf } from "../project";
import { Stage, type Reading } from "../renderer/stage";
import { planOf } from "../schedule";
import type { Issue, Review } from "../schemas";
import {
  dayWords,
  hasInside,
  hourWords,
  mainOf,
  OPENING_CHOICES,
  partName,
  tidy,
  whenWords,
  zoneWords,
  type StepName,
} from "./guide";
import { LivePage, Phone } from "./live-page";
import { LIVE, StepBody, Tile } from "./shell";

/** The last look: play it all, see when it opens, and let it go. */
export function SendStep({ onStep }: { onStep: (s: StepName) => void }) {
  const { session, snap, doc, run, assets, opened, partner } = useEditing();
  const online = useOnline();
  const me = useCouple().data?.me.display_name ?? "You";
  const [watching, setWatching] = useState(false);
  const [reading, setReading] = useState<Reading>({ still: false, plain: false });
  const [sent, setSent] = useState<"now" | "later" | null>(null);
  const inside = hasInside(doc);
  // Pages nobody wrote on are left out, and the last one left is the end of it.
  useEffect(() => {
    run((d) => {
      const clean = tidy(d, opened);
      return clean === d ? d : c.endAtLastChapter(clean);
    });
    void session.flush();
    // Once, on the way in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { id, revision } = snap.draft;
  const settled = snap.save === "saved";
  const review = useQuery({
    queryKey: [...keys.studioOwn, "review", id, revision],
    queryFn: () => studioApi.validate(id, revision),
    enabled: settled && online && !sent,
    staleTime: 0,
    gcTime: 0,
  });
  const main = mainOf(doc);
  if (!main) return null;
  const chapter = chapterOf(doc, main, assets);
  const clock = {
    now: Date.parse(snap.draft.server_now),
    endsAt: planOf(doc).finalAt ?? undefined,
  };
  const how = OPENING_CHOICES.find((o) => o.id === (doc.theme.opening ?? "none"))?.name;
  const parts = main.block_ids.flatMap((bid) => doc.blocks.find((b) => b.id === bid) ?? []);

  return (
    <StepBody
      live={
        <div className="flex items-center gap-5">
          <Phone className={LIVE} label="The front">
            <LivePage chapter={chapter} scene={chapter.scenes[0].id} {...clock} />
          </Phone>
          <button
            type="button"
            onClick={() => setWatching(true)}
            className="press flex flex-col items-center gap-3 text-[15px] font-semibold text-plum"
          >
            <span className="flex size-16 items-center justify-center rounded-full bg-plum text-surface">
              <svg
                viewBox="0 0 24 24"
                width="28"
                height="28"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M8 5.2v13.6c0 .8.9 1.3 1.6.8l10-6.8a1 1 0 0 0 0-1.6l-10-6.8C8.9 3.9 8 4.4 8 5.2Z" />
              </svg>
            </span>
            Play it all
          </button>
        </div>
      }
    >
      {sent ? (
        <div className="flex flex-col gap-4" role="status">
          <h2 className="m-0 font-text text-[26px] font-[500] leading-tight">
            {sent === "now" ? `${partner} has it` : "All set"}
          </h2>
          <Para>
            {sent === "now"
              ? `${partner} can open it right now.`
              : `It stays hidden, and opens by itself on ${whenWords(doc.event_date, doc.final_local_time, doc.timezone)}.`}
          </Para>
          {sent === "later" && (
            <Note>You can still change it until then. You’ll find it in Studio.</Note>
          )}
          <LinkButton href={routes.studio}>Done</LinkButton>
        </div>
      ) : (
        <>
          <dl className="m-0 flex flex-col">
            <Fact name="For" onChange={undefined}>
              {partner}
            </Fact>
            {doc.releases.length > 1 && (
              <Fact name="Leading up to it" onChange={() => onStep("inside")}>
                {`${doc.releases.length - 1} ${doc.releases.length === 2 ? "day" : "days"}, from ${longDateYear(c.inOrder(doc.releases)[0].local_date)}`}
              </Fact>
            )}
            <Fact name="Inside" onChange={() => onStep("inside")}>
              {parts
                .filter((b) => b.kind !== "hero")
                .map((b) => partName(b.kind))
                .join(", ") || "Nothing yet"}
            </Fact>
            <Fact name="Opens with" onChange={() => onStep("opening")}>
              {how ?? "Straight in"}
            </Fact>
          </dl>
          {!settled && snap.save !== "saving" && snap.save !== "waiting" ? (
            <Note tone="amber">
              Your last changes haven’t saved yet.
              <span>
                <Small onClick={session.retry}>Try again</Small>
              </span>
            </Note>
          ) : (
            <QueryState queries={[review]} loading={<Skeleton lines={2} />}>
              {(r) => (
                <Ready
                  review={r}
                  inside={inside}
                  busy={!settled}
                  onStep={onStep}
                  onSent={setSent}
                />
              )}
            </QueryState>
          )}
        </>
      )}
      {watching && (
        <Stage
          chapter={chapter}
          title="Your preview"
          from={me}
          reading={reading}
          onReading={setReading}
          {...clock}
          onClose={() => setWatching(false)}
        />
      )}
    </StepBody>
  );
}

function Fact({
  name,
  onChange,
  children,
}: {
  name: string;
  onChange?: () => void;
  children: string;
}) {
  return (
    <div className="border-b border-line py-2.5 last:border-b-0">
      <dt className="text-[13px] font-semibold text-stone">{name}</dt>
      <dd className="m-0 flex items-center gap-3 text-[16px] font-medium leading-snug">
        <span className="min-w-0 grow">{children}</span>
        {onChange && (
          <button
            type="button"
            onClick={onChange}
            aria-label={`Change: ${name}`}
            className="press -my-3 min-h-11 shrink-0 px-2 text-[15px] font-semibold text-plum"
          >
            Change
          </button>
        )}
      </dd>
    </div>
  );
}

/** What they just chose, in full view with the button that does it. */
const bringUp = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Which step puts a problem right. */
const stepFor = (i: Issue): StepName => (i.block_id || i.field === "block_ids" ? "inside" : "day");

function Ready({
  review,
  inside,
  busy,
  onStep,
  onSent,
}: {
  review: Review;
  inside: boolean;
  busy: boolean;
  onStep: (s: StepName) => void;
  onSent: (how: "now" | "later") => void;
}) {
  const { session, snap, doc, run, opened, partner } = useEditing();
  const publish = usePublish();
  const online = useOnline();
  const [key] = useState(() => crypto.randomUUID());
  const [how, setHow] = useState<"now" | "later" | null>(null);
  const { draft } = snap;
  const waiting = doc.releases.filter((r) => !opened.has(r.id));
  const late = review.errors.some((e) => e.code === "in_the_past");
  const adrift = review.errors.some((e) => e.code === "finale_mismatch");
  const other = review.errors.filter(
    (e) => e.code !== "in_the_past" && e.code !== "finale_mismatch",
  );

  const send = (now: boolean) =>
    publish.mutate(
      {
        id: draft.id,
        revision: draft.revision,
        openNow: now ? waiting.map((r) => r.id) : [],
        key: `${key}:${draft.revision}:${now ? "now" : "later"}`,
      },
      {
        onSuccess: async () => {
          onSent(now ? "now" : "later");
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

  if (!inside)
    return (
      <div className="flex flex-col gap-3">
        <Note tone="amber">
          There’s nothing inside yet. Write a few words or add a photo first.
        </Note>
        <Button onClick={() => onStep("inside")}>Put something inside</Button>
      </div>
    );
  if (other.length > 0 || adrift)
    return (
      <div className="flex flex-col gap-3">
        {other.map((e, i) => (
          <Note key={i} tone="amber">
            {e.message}
            <span>
              <Small onClick={() => onStep(stepFor(e))}>Put it right</Small>
            </span>
          </Note>
        ))}
        {adrift && (
          <Note tone="amber">
            The last page opens on a different day from the one you chose.
            <span>
              <Small onClick={() => run(c.endAtLastChapter)}>Use the last page’s day</Small>
            </span>
          </Note>
        )}
      </div>
    );
  const off = !online || publish.isPending || busy;
  const days = doc.releases.length;
  const at = `${weekdayDate(doc.event_date)}, ${doc.final_local_time === "00:00" ? "midnight" : time12(doc.final_local_time)}`;
  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="m-0 font-text text-[20px] font-[500]">When should {partner} get it?</h2>
      <div role="group" aria-label="When to send it" className="grid grid-cols-2 gap-2.5">
        <Tile
          on={how === "now"}
          name="Send now"
          about="They can open it straight away"
          onPick={() => setHow("now")}
        />
        <Tile
          on={how === "later"}
          name="Schedule"
          about={late ? "The time you chose has gone by" : at}
          onPick={() => setHow("later")}
        />
      </div>
      {how === "now" && (
        <div key="now" ref={bringUp} className="flex scroll-mb-5 flex-col gap-3">
          <Para>
            {waiting.length > 1 &&
              `${waiting.length === 2 ? "Both" : `All ${waiting.length}`} days open at once. `}
            {partner} will be able to open it straight away. This can’t be taken back once it’s
            seen.
          </Para>
          <Button loading={publish.isPending || busy} disabled={off} onClick={() => send(true)}>
            Send it now
          </Button>
        </div>
      )}
      {how === "later" && late && (
        <div key="late" ref={bringUp} className="flex scroll-mb-5 flex-col gap-3">
          <Note tone="amber">
            {days > 1
              ? "One of the days you chose has already gone by."
              : `${whenWords(doc.event_date, doc.final_local_time, doc.timezone)} has already gone by.`}
          </Note>
          <Button onClick={() => onStep("day")}>Pick another day</Button>
        </div>
      )}
      {how === "later" && !late && (
        <div key="later" ref={bringUp} className="flex scroll-mb-5 flex-col gap-3">
          <dl className="m-0 flex flex-col">
            <Fact name="Day" onChange={() => onStep("day")}>
              {dayWords(doc.event_date)}
            </Fact>
            <Fact name="Time" onChange={() => onStep("day")}>
              {`${hourWords(doc.final_local_time)}, ${zoneWords(doc.timezone)}`}
            </Fact>
          </dl>
          <Button loading={publish.isPending || busy} disabled={off} onClick={() => send(false)}>
            Schedule it
          </Button>
          <Note>It stays hidden until then, and you can still change it.</Note>
        </div>
      )}
    </section>
  );
}

"use client";

import { useState, type ReactNode } from "react";

import { Button, Field, Para, Segmented, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useAnniversary } from "@/features/anniversary/hooks";
import type { Idea } from "@/features/assist/api";
import { FilledIn } from "@/features/assist/filled-in";
import { useBirthday } from "@/features/birthday/hooks";
import { useCouple } from "@/features/couple/hooks";
import { useEvent } from "@/features/together/hooks";
import type { Event } from "@/lib/api/types";
import { iso, longDateYear, time12 } from "@/lib/dates";
import { useGoBack, useReplace } from "@/lib/hooks/use-go-back";
import { FILLS_SCREEN } from "@/lib/hooks/use-keyboard-inset";
import { readableMessage } from "@/lib/query/client";
import { useOnline } from "@/lib/query/offline";
import { routes } from "@/lib/routes";
import { useIdea } from "@/lib/store/idea";
import { notify } from "@/lib/store/toast";
import { today } from "@/lib/today";
import { studioApi, type LinkMode, type NewExperience } from "../api";
import { INDEPENDENT } from "../editor/plan-panels";
import { ALL_DAYS, hasSlots, SlotPicker, wantedSlots } from "../editor/slots";
import { useCreateExperience } from "../hooks";
import { DayFields } from "../make/day-fields";
import { lookFor, prepare } from "../make/guide";
import { StepHeader, Tile } from "../make/shell";
import { CUSTOM_OCCASION, limits, occasions, template } from "../registry";
import { addCalendarDays } from "../schedule";
import { CarryOn } from "../carry-on";

const MORNING = "08:00";
const MIDNIGHT = "00:00";

/** The next time a month and day comes round. */
function nextOn(monthDay: string, from: string): string {
  const year = Number(from.slice(0, 4));
  const here = `${year}-${monthDay}`;
  return here >= from ? here : `${year + 1}-${monthDay}`;
}

/** The ones most people come for. The others wait behind "More". */
const USUAL = ["birthday", "anniversary", "just-because", "valentine", "appreciation"];
const nameFor = (o: { id: string; label: string }) =>
  o.id === "appreciation" ? "Thank you" : o.label;

export function NewScreen({
  event,
  occasion,
  idea,
}: {
  event?: string;
  occasion?: string;
  idea?: Idea;
}) {
  const linked = useEvent(event ?? "");
  const birthday = useBirthday();
  const anniversary = useAnniversary();
  const { goBack } = useGoBack(event ? routes.event(event) : routes.studio);
  const loading = <Skeleton lines={5} />;
  // The dates Amorae already knows only fill the form in, so it doesn't fail
  // for want of them.
  const known = {
    partner_birthday: birthday.data?.partner?.days_until,
    anniversary: anniversary.data?.days_until,
  };
  const asking = birthday.isPending || anniversary.isPending;
  return (
    <div className="flex flex-col bg-bg" style={FILLS_SCREEN}>
      <StepHeader step="day" onBack={goBack} />
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-[600px] flex-col gap-8 px-6 pb-10 pt-5">
          {event ? (
            <QueryState queries={[linked]} loading={loading}>
              {(e) => (asking ? loading : <Form event={e} known={known} occasion={occasion} />)}
            </QueryState>
          ) : asking ? (
            loading
          ) : (
            <Form known={known} occasion={idea?.occasion ?? occasion} idea={idea} />
          )}
        </div>
      </main>
    </div>
  );
}

/** Part of the form: a question, and room for the answer. */
function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="m-0 font-text text-[22px] font-[500] leading-tight tracking-[-0.01em]">
        {label}
      </h2>
      {children}
    </section>
  );
}

function Form({
  event,
  occasion: asked,
  known,
  idea,
}: {
  event?: Event;
  occasion?: string;
  known: Record<string, number | undefined>;
  idea?: Idea;
}) {
  const couple = useCouple().data;
  const partner = couple?.partner?.display_name ?? "your partner";
  const first = partner.split(" ")[0];
  const me = couple?.me.display_name.split(" ")[0] ?? "me";
  const replace = useReplace();
  const online = useOnline();
  const create = useCreateExperience();
  const give = useIdea((s) => s.give);
  const now = iso(today());

  const dateFor = (id: string): string => {
    const o = occasions.find((x) => x.id === id);
    const away = o?.date_source ? known[o.date_source] : undefined;
    if (away !== undefined) return addCalendarDays(now, away);
    return o?.suggested_month_day ? nextOn(o.suggested_month_day, now) : addCalendarDays(now, 7);
  };
  const timeFor = (id: string) =>
    occasions.find((x) => x.id === id)?.date_source ? MIDNIGHT : MORNING;
  const dateIsOpen = (id: string) => {
    const source = occasions.find((x) => x.id === id)?.date_source;
    return !source || known[source] === undefined;
  };

  const start0 = occasions.some((o) => o.id === asked)
    ? (asked as string)
    : event || idea
      ? CUSTOM_OCCASION
      : null;
  const [occasion, setOccasion] = useState<string | null>(start0);
  const [all, setAll] = useState(
    start0 !== null && start0 !== CUSTOM_OCCASION && !USUAL.includes(start0),
  );
  const [label, setLabel] = useState(event?.title ?? idea?.title ?? "");
  const [mode, setMode] = useState<LinkMode>("use_event_time");
  const [own, setOwn] = useState<{ date?: string; time?: string }>(() =>
    // A birthday is when it is, whatever day was worked out from a line.
    idea?.date && start0 && dateIsOpen(start0) ? { date: idea.date } : {},
  );
  const [zone, setZone] = useState(couple?.timezone ?? "UTC");
  const [picked, setPicked] = useState(idea?.run ? { ...ALL_DAYS, plan: idea.run } : ALL_DAYS);
  const [spread, setSpread] = useState(Boolean(idea?.run));
  const [key] = useState(() => crypto.randomUUID());
  const [opened] = useState(() => Date.now());
  const [going, setGoing] = useState(false);

  const named = occasions.find((o) => o.id === occasion);
  const following = event !== undefined && mode === "use_event_time";
  const date = following ? event.date : (own.date ?? event?.date ?? dateFor(occasion ?? ""));
  const time =
    following && event.start_time
      ? event.start_time
      : (own.time ?? (event ? event.start_time || MIDNIGHT : timeFor(occasion ?? "")));
  const timezone = following ? (couple?.timezone ?? zone) : zone;
  const name = (
    idea?.title ||
    event?.title ||
    (named ? `${nameFor(named)} for ${partner}` : label)
  ).slice(0, limits.title);
  const when = { date, time, timezone };
  const canSpread = occasion !== null && hasSlots(occasion);
  // Nothing to go by, so the day is ours and not one they know of.
  const guessed =
    !event && !own.date && named && dateIsOpen(named.id) && !named.suggested_month_day;
  const shown = occasions.filter((o) => all || USUAL.includes(o.id));
  const tiles = all ? shown : USUAL.flatMap((id) => shown.find((o) => o.id === id) ?? []);

  const pick = (id: string) => {
    setOccasion(id);
    setPicked(ALL_DAYS);
  };

  const start = () => {
    if (!occasion) return;
    const slots = spread && canSpread ? wantedSlots(occasion, picked, when, opened) : [];
    const look = idea?.style && template(idea.style) ? idea.style : lookFor(occasion);
    const body: NewExperience = {
      occasion,
      occasion_label: named ? undefined : label.trim(),
      title: name.trim(),
      event_date: date,
      timezone,
      final_local_time: time,
      // A countdown, if they turn one on, would start with the first of these.
      countdown_days: Math.max(0, ...slots.map((s) => -s.day_offset)),
      template_id: look,
      blank: slots.length === 0,
      slots: slots.length ? slots : undefined,
      source: event && {
        event_id: event.id,
        reviewed_anchor: {
          date: event.date,
          timezone: couple?.timezone ?? zone,
          ...(event.start_time && { start_time: event.start_time }),
        },
        mode,
      },
    };
    setGoing(true);
    create.mutate(
      { body, key },
      {
        onSuccess: async (d) => {
          // Greeting, letter and opening in place before they see it. If this
          // doesn't get through, the maker does the same when it opens.
          await studioApi
            .save(d.id, d.revision, prepare(d.document, { name: first, me }))
            .catch(() => undefined);
          replace(routes.studioMake(d.id, { step: "front" }));
        },
        onError: (e) => {
          setGoing(false);
          notify(readableMessage(e));
        },
      },
    );
  };

  return (
    <>
      {!event && !idea && <CarryOn />}
      {idea && (
        <FilledIn
          other="Make it a plan instead"
          onOther={() =>
            replace(routes.eventNew({ idea: give({ ...idea, kind: "plan", title: name }) }))
          }
        />
      )}

      <Part label={`What are you making for ${first}?`}>
        <div role="group" aria-label="What it’s for" className="grid grid-cols-2 gap-2.5">
          {tiles.map((o) => (
            <Tile
              key={o.id}
              raised
              on={occasion === o.id}
              name={nameFor(o)}
              onPick={() => pick(o.id)}
            />
          ))}
          {all ? (
            <Tile
              raised
              on={occasion === CUSTOM_OCCASION}
              name="Something else"
              onPick={() => pick(CUSTOM_OCCASION)}
            />
          ) : (
            <Tile
              raised
              on={occasion === CUSTOM_OCCASION}
              name="More"
              onPick={() => setAll(true)}
            />
          )}
        </div>
        {occasion === CUSTOM_OCCASION && (
          <Field
            label="Call it"
            name="occasion-label"
            placeholder="First day at the new job"
            value={label}
            maxLength={limits.title}
            onChange={(e) => setLabel(e.target.value)}
          />
        )}
      </Part>

      {occasion && (
        <Part label="When should it open?">
          {event && (
            <>
              <div className="rounded-card bg-surface p-4">
                <p className="m-0 font-semibold">{event.title}</p>
                <p className="m-0 text-support text-stone">
                  {longDateYear(event.date)}
                  {event.start_time ? `, ${time12(event.start_time)}` : ", no time set"}
                </p>
              </div>
              <Segmented
                label="Which date"
                value={mode}
                options={[
                  { value: "use_event_time", label: "With the event" },
                  { value: "keep_schedule", label: "Another time" },
                ]}
                onChange={setMode}
              />
            </>
          )}
          <DayFields
            key={`${occasion}:${mode}`}
            partner={first}
            value={{ date, time, zone: timezone }}
            dateFixed={following}
            timeFixed={following && Boolean(event?.start_time)}
            onChange={(w) => {
              setOwn({ date: w.date, time: w.time });
              setZone(w.zone);
            }}
          />
          {guessed && (
            <Para size="support">
              We’ve put in a week from today. Change it if you like. You can also send it straight
              away once it’s finished.
            </Para>
          )}
          {event && <Para size="support">{INDEPENDENT}</Para>}
        </Part>
      )}

      {canSpread && occasion && (
        <Part label="All at once, or a bit each day?">
          <div className="grid grid-cols-2 gap-2.5">
            <Tile
              raised
              on={!spread}
              name="Just the day"
              about="One surprise"
              onPick={() => setSpread(false)}
            />
            <Tile
              raised
              on={spread}
              name="A few days"
              about="Something small on the way there"
              onPick={() => setSpread(true)}
            />
          </div>
          {spread && (
            <SlotPicker occasion={occasion} value={picked} onChange={setPicked} when={when} />
          )}
        </Part>
      )}

      {occasion && (
        <Button
          loading={going}
          disabled={!online || !name.trim() || (!named && !label.trim())}
          onClick={start}
        >
          {online ? "Next: the front" : "Needs a connection"}
        </Button>
      )}
    </>
  );
}

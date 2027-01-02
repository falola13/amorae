"use client";

import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import {
  BareInput,
  BareTextarea,
  Button,
  ComposeBar,
  Para,
  Segmented,
  Sheet,
  Skeleton,
} from "@/components/ui/kit";
import { QueryState, inPage } from "@/components/ui/query-state";
import { PickRow } from "@/components/ui/pick-row";
import { RemindersEditor } from "@/features/together/components/reminders-editor";
import { isApiError } from "@/lib/api/errors";
import type { Idea } from "@/features/assist/api";
import { FilledIn } from "@/features/assist/filled-in";
import { useCanMake } from "@/features/studio/entry-points";
import { CUSTOM_OCCASION } from "@/features/studio/registry";
import { useCouple } from "@/features/couple/hooks";
import { canChangeEventKind } from "@/features/together/events";
import { useEvent, useSaveEvent } from "@/features/together/hooks";
import { usePrefs } from "@/features/settings/hooks";
import { eventSchema, type EventInput } from "@/lib/api/schemas";
import type { Event } from "@/lib/api/types";
import { iso } from "@/lib/dates";
import { useGoBack, useReplace } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { ideaFor, useIdea } from "@/lib/store/idea";
import { today } from "@/lib/today";

export default function NewEventPage() {
  return (
    <Suspense fallback={null}>
      <EventForm />
    </Suspense>
  );
}

function EventForm() {
  const params = useSearchParams();
  const editId = params.get("edit") ?? undefined;
  // Validated as a date since it comes from a URL param.
  const on = params.get("on");
  const startOn = on && /^\d{4}-\d{2}-\d{2}$/.test(on) ? on : undefined;
  const turn = params.get("idea");
  const existing = useEvent(editId ?? "");
  const { goBack } = useGoBack(editId ? routes.event(editId) : routes.events);

  if (!editId) return <EventComposer key={turn} startOn={startOn} idea={ideaFor(turn, "plan")} />;
  return (
    <QueryState
      queries={[existing]}
      frame={inPage}
      loading={
        <>
          <ComposeBar onCancel={goBack} label="Edit event" busy />
          <Skeleton />
        </>
      }
    >
      {(event) => <EventComposer editId={editId} event={event} />}
    </QueryState>
  );
}

function EventComposer({
  editId,
  event,
  startOn,
  idea,
}: {
  editId?: string;
  event?: Event;
  startOn?: string;
  idea?: Idea;
}) {
  // Back to where the form was opened from, which also drops it from history.
  const { goBack } = useGoBack(editId ? routes.event(editId) : routes.events);
  const [leaving, setLeaving] = useState(false);
  const save = useSaveEvent();
  const canMake = useCanMake();
  const replace = useReplace();
  const give = useIdea((s) => s.give);
  const couple = useCouple();
  const prefs = usePrefs();
  const meId = couple.data?.me.id;
  const partnerName = couple.data?.partner?.display_name;
  // Ticking checklist items off happens on the event page, not here.
  const keptChecklist = event?.checklist.map((item) => item.text).join("\n") ?? "";
  const [checklist, setChecklist] = useState(keptChecklist);
  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    setError,
    getValues,
    formState: { errors, dirtyFields },
  } = useForm<EventInput>({
    resolver: zodResolver(eventSchema),
    defaultValues: event
      ? {
          title: event.title,
          date: event.date,
          start_time: event.start_time ?? "",
          end_time: event.end_time ?? "",
          location: event.location ?? "",
          reminders: event.reminders ?? [],
          notes: event.notes ?? "",
          kind: event.kind,
        }
      : {
          title: idea?.title ?? "",
          date: idea?.date || (startOn ?? iso(today())),
          start_time: idea?.start_time ?? "",
          end_time: "",
          location: idea?.location ?? "",
          // What new events had before there was a setting for it.
          reminders: ["1 hour before"],
          notes: "",
          kind: "together",
        },
  });

  // New events only: once the person's default shows up, use it — but not
  // over a reminder they've already touched, and never on an edit (that one
  // keeps whatever the event already had).
  useEffect(() => {
    // Checked against undefined, not falsy: "" is a real choice (no reminder).
    if (event || dirtyFields.reminders || prefs.data?.default_event_reminder === undefined) return;
    const d = prefs.data.default_event_reminder;
    setValue("reminders", d ? [d] : []);
  }, [event, prefs.data?.default_event_reminder, dirtyFields.reminders, setValue]);

  // dirtyFields, not isDirty: filling in the default reminder isn't typing.
  const dirty = Object.keys(dirtyFields).length > 0 || checklist !== keptChecklist;
  const cancel = () => (dirty ? setLeaving(true) : goBack());
  useAskBeforeBack(dirty, () => setLeaving(true));

  const kind = watch("kind");
  // Only the creator gets to change this; an edit by anyone else keeps it hidden.
  const canPickKind = !event || canChangeEventKind(event, meId);

  const onSubmit = (v: EventInput) => {
    const input: EventInput = {
      ...v,
      checklist: checklist.split("\n"),
      start_time: v.start_time || undefined,
      end_time: v.end_time || undefined,
      location: v.location || undefined,
      // Always sent: on an edit, [] is how the last one is cleared.
      reminders: v.reminders ?? [],
      notes: v.notes || undefined,
      kind: canPickKind ? v.kind : undefined,
    };
    save.mutate(
      { id: editId, input },
      {
        onSuccess: goBack,
        onQueued: goBack,
        onError: (err) => {
          const m = isApiError(err) ? err.fields?.reminders : undefined;
          if (m) setError("reminders", { message: m });
        },
      },
    );
  };

  return (
    <>
      <ComposeBar
        onCancel={cancel}
        label={editId ? "Edit event" : "New plan"}
        onDone={() => void handleSubmit(onSubmit)()}
        busy={save.isPending}
      />
      <main className="flex grow flex-col">
        <form
          method="post"
          onSubmit={handleSubmit(onSubmit)}
          className="flex grow flex-col px-6 pt-5"
          noValidate
        >
          {idea ? (
            <div className="mb-5">
              <FilledIn
                other="Make it a surprise instead"
                onOther={
                  canMake
                    ? () =>
                        replace(
                          routes.studioNew({
                            idea: give({
                              ...idea,
                              kind: "surprise",
                              title: getValues("title"),
                              occasion: idea.occasion || CUSTOM_OCCASION,
                            }),
                          }),
                        )
                    : undefined
                }
              />
            </div>
          ) : null}
          <BareInput
            // "together" in the question would be wrong for a just-me plan.
            label={kind === "mine" ? "What’s the plan?" : "What would you like to do together?"}
            placeholder={kind === "mine" ? "Dentist, a work dinner…" : "Date night"}
            autoFocus={!editId && !idea}
            className="h-11 text-title"
            aria-invalid={!!errors.title}
            {...register("title")}
          />
          {errors.title ? (
            <div role="alert" className="mt-1 text-support text-red">
              {errors.title.message}
            </div>
          ) : null}
          {canPickKind ? (
            <Controller
              name="kind"
              control={control}
              render={({ field }) => (
                <div className="mt-4 flex flex-col gap-1.5">
                  <div className="text-support font-semibold text-stone">Who&rsquo;s it for?</div>
                  <Segmented
                    label="Who’s it for?"
                    options={[
                      { value: "together", label: "Both of us" },
                      { value: "mine", label: "Just me" },
                    ]}
                    value={field.value}
                    onChange={field.onChange}
                  />
                </div>
              )}
            />
          ) : null}
          <div className="pebble mt-6 flex flex-col px-[22px] py-1 [&>*:last-child]:border-b-0">
            <Controller
              name="date"
              control={control}
              render={({ field }) => (
                <PickRow
                  icon="calendar"
                  label="Date"
                  value={field.value}
                  type="date"
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              name="start_time"
              control={control}
              render={({ field }) => (
                <PickRow
                  icon="clock"
                  label="Starts"
                  value={field.value ?? ""}
                  type="time"
                  onChange={field.onChange}
                  placeholder="Add a time"
                />
              )}
            />
            <Controller
              name="end_time"
              control={control}
              render={({ field }) => (
                <PickRow
                  icon="clock"
                  label="Ends"
                  value={field.value ?? ""}
                  type="time"
                  onChange={field.onChange}
                  placeholder="Add a time"
                />
              )}
            />
            <Controller
              name="location"
              control={control}
              render={({ field }) => (
                <PickRow
                  icon="pin"
                  label="Location"
                  value={field.value ?? ""}
                  type="text"
                  onChange={field.onChange}
                  placeholder="Add a place"
                />
              )}
            />
            <Controller
              name="reminders"
              control={control}
              render={({ field }) => (
                <RemindersEditor
                  value={field.value ?? []}
                  onChange={field.onChange}
                  error={errors.reminders?.message}
                />
              )}
            />
          </div>
          <Para size="support" className="mt-1.5">
            {/* Both of you see every event; what differs is who's reminded. */}
            {kind === "mine"
              ? `${partnerName ?? "Your partner"} can see it, but only you get reminded.`
              : "You’ll both get the reminder."}
          </Para>
          <div className="mt-5">
            <BareTextarea
              label="Checklist"
              rows={3}
              placeholder={"Book the table\nAsk about parking"}
              className="min-h-[84px] text-bodylg"
              value={checklist}
              onChange={(e) => setChecklist(e.target.value)}
            />
            <div className="pt-1.5 text-support text-stone">
              One per line. You can tick these off on the day.
            </div>
          </div>
          <div className="mt-5">
            <BareTextarea
              label="Notes"
              rows={3}
              placeholder="Anything worth remembering for the day."
              className="min-h-[84px] text-bodylg"
              {...register("notes")}
            />
          </div>
          <button type="submit" className="sr-only">
            Save
          </button>
        </form>
      </main>

      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave without saving?"
        labelledBy="event-leave-h"
      >
        <Para>What you have written here won&rsquo;t be kept.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={() => setLeaving(false)}>Keep writing</Button>
          <Button variant="text" onClick={goBack}>
            Leave
          </Button>
        </div>
      </Sheet>
    </>
  );
}

"use client";

import { useState } from "react";

import { Alert, BareTextarea, Button, Para, Sheet, Skeleton } from "@/components/ui/kit";
import { SharedNotice, needsBoth } from "@/features/assist/shared";
import { readableMessage } from "@/lib/query/client";
import { notify } from "@/lib/store/toast";
import type { PrayerIdea, PrayerPoint } from "@/lib/api/types";
import { useSuggestPrayers } from "../hooks";
import {
  MAX_REQUEST,
  addLabel,
  buildPoints,
  defaultTicked,
  resolveVerses,
  roomLine,
  toggleTick,
} from "../suggest";

type Suggest = ReturnType<typeof useSuggestPrayers>;

/**
 * Prayers drafted for the two of you, to tick and add to the week. The request is made by the
 * screen that opens this (one tap, one request), never by mounting, so a re-render or a
 * remount can't spend one of the day's few.
 */
export function SuggestSheet({
  suggest,
  open,
  onClose,
  room,
  existing,
  onAdd,
}: {
  suggest: Suggest;
  open: boolean;
  onClose: () => void;
  /** How many more points the week can take. */
  room: number;
  /** How many points it has now, so the new ones land after them. */
  existing: number;
  onAdd: (points: PrayerPoint[]) => void;
}) {
  // Held here so the sheet knows there is something to lose.
  const [asking, setAsking] = useState("");
  const close = () => {
    setAsking("");
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      dirty={asking.trim() !== ""}
      title="Suggested prayers"
      labelledBy="suggest-h"
    >
      <Body
        suggest={suggest}
        asking={asking}
        setAsking={setAsking}
        onClose={close}
        room={room}
        existing={existing}
        onAdd={onAdd}
      />
    </Sheet>
  );
}

function Body({
  suggest,
  asking,
  setAsking,
  onClose,
  room,
  existing,
  onAdd,
}: {
  suggest: Suggest;
  asking: string;
  setAsking: (v: string) => void;
  onClose: () => void;
  room: number;
  existing: number;
  onAdd: (points: PrayerPoint[]) => void;
}) {
  const ideas = suggest.data;
  const again = () => suggest.mutate(asking.trim());

  return (
    <>
      {suggest.isPending ? (
        <div role="status" className="flex flex-col gap-3">
          <Para>Thinking about your week…</Para>
          <Skeleton />
        </div>
      ) : needsBoth(suggest.error) ? (
        <SharedNotice onReady={again} />
      ) : suggest.isError ? (
        <div className="flex flex-col gap-3">
          <Alert message={readableMessage(suggest.error)} />
          <Button variant="secondary" onClick={again}>
            Try again
          </Button>
        </div>
      ) : ideas ? (
        // Keyed on the request, so a fresh set starts with its own ticks.
        <Picker
          key={suggest.submittedAt}
          ideas={ideas}
          room={room}
          existing={existing}
          onAdd={onAdd}
          onClose={onClose}
          change={
            <div className="flex flex-col gap-2">
              <BareTextarea
                label="Ask for something different"
                rows={2}
                maxLength={MAX_REQUEST}
                value={asking}
                onChange={(e) => setAsking(e.target.value)}
                placeholder="More about Ben’s interview, shorter, about our finances…"
                data-field
                className="min-h-[60px] rounded-input border border-edge bg-surface p-3 text-[16px] focus:border-plum focus:ring-4 focus:ring-plum/15"
              />
              <div className="flex justify-end">
                <Button variant="secondary" onClick={again}>
                  Try again
                </Button>
              </div>
            </div>
          }
        />
      ) : null}
    </>
  );
}

function Picker({
  ideas,
  room,
  existing,
  onAdd,
  onClose,
  change,
}: {
  ideas: PrayerIdea[];
  room: number;
  existing: number;
  onAdd: (points: PrayerPoint[]) => void;
  onClose: () => void;
  change: React.ReactNode;
}) {
  const [ticked, setTicked] = useState(() => defaultTicked(ideas.length, room));
  const [adding, setAdding] = useState(false);
  const line = roomLine(room);

  const add = async () => {
    const chosen = ideas.filter((_, i) => ticked.has(i));
    if (chosen.length === 0) return;
    setAdding(true);
    // A verse that won't load must never stop the prayer being added.
    const verses = await resolveVerses(chosen);
    onAdd(buildPoints(chosen, verses, existing));
    notify("Added. Change any of them as you like.");
    onClose();
  };

  return (
    <>
      <Para>Drafted from what you’ve shared this week. Pick the ones you want.</Para>
      <ul className="m-0 flex list-none flex-col p-0" aria-label="Suggested prayers">
        {ideas.map((idea, i) => {
          const id = `suggest-${i}`;
          const on = ticked.has(i);
          return (
            <li key={`${i}-${idea.title}`} className="border-b border-line last:border-b-0">
              <label
                htmlFor={id}
                className="flex cursor-pointer items-start gap-3.5 py-3.5 has-[:disabled]:cursor-default has-[:disabled]:opacity-60"
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={on}
                  disabled={adding || (!on && ticked.size >= room)}
                  onChange={() => setTicked((t) => toggleTick(t, i, room))}
                  className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-plum"
                />
                <span className="flex min-w-0 grow flex-col gap-0.5">
                  <span className="text-[16px] font-semibold text-ink">{idea.title}</span>
                  {idea.text ? <span className="text-support text-stone">{idea.text}</span> : null}
                  {idea.scripture ? (
                    <span className="text-support font-semibold text-plum">{idea.scripture}</span>
                  ) : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {line ? <p className="m-0 text-support text-stone">{line}</p> : null}
      <hr className="m-0 border-0 border-t border-line" />
      {change}
      <div className="flex flex-col gap-1">
        <Button loading={adding} disabled={ticked.size === 0} onClick={add}>
          {addLabel(ticked.size)}
        </Button>
        <Button variant="text" disabled={adding} onClick={onClose}>
          Not now
        </Button>
      </div>
    </>
  );
}

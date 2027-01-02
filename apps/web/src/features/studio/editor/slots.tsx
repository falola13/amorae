"use client";

import { useState } from "react";

import { Segmented } from "@/components/ui/kit";
import { longDate, time12 } from "@/lib/dates";
import type { Kind } from "../blocks/content";
import { occasions, type Slot } from "../registry";
import { addCalendarDays, wallAt } from "../schedule";
import { KIND_NAMES } from "./words";

/** Which of an occasion's suggested days are wanted. */
export type Picked = { plan: string; skipped: number[] };
export const ALL_DAYS: Picked = { plan: "", skipped: [] };

type When = { date: string; time: string; timezone: string };

const plansOf = (occasion: string) => {
  const o = occasions.find((x) => x.id === occasion);
  return o
    ? [
        { id: "", label: "A few days", slots: o.suggested_slots },
        ...(o.collections ?? []).map((c) => ({ id: c.id, label: c.label, slots: c.slots })),
      ]
    : [];
};
export const hasSlots = (occasion: string) => plansOf(occasion).length > 0;

const placed = (s: Slot, w: When) => ({
  date: addCalendarDays(w.date, s.day_offset),
  time: s.time === "target" ? w.time : s.time,
});
const gone = (s: Slot, w: When, now: number) => {
  const at = placed(s, w);
  const here = wallAt(now, w.timezone);
  // The day itself can still be opened by hand; an earlier one can't be had back.
  return s.day_offset !== 0 && `${at.date}T${at.time}` <= `${here.date}T${here.time}`;
};

/** The days picked that haven't already gone by. */
export function wantedSlots(occasion: string, picked: Picked, w: When, now: number): Slot[] {
  const slots = plansOf(occasion).find((p) => p.id === picked.plan)?.slots ?? [];
  return slots.filter((s, i) => !picked.skipped.includes(i) && !gone(s, w, now));
}

const awayFromDay = (offset: number) =>
  offset === 0
    ? "On the day"
    : `${Math.abs(offset)} ${Math.abs(offset) === 1 ? "day" : "days"} ${offset < 0 ? "before" : "after"}`;

export function SlotPicker({
  occasion,
  value,
  onChange,
  when,
  taken = [],
}: {
  occasion: string;
  value: Picked;
  onChange: (p: Picked) => void;
  when: When;
  /** Chapters there are already, which are left as they are. */
  taken?: { local_date: string; local_time: string }[];
}) {
  const [now] = useState(() => Date.now());
  const plans = plansOf(occasion);
  const slots = plans.find((p) => p.id === value.plan)?.slots ?? [];
  const passed = slots.filter((s) => gone(s, when, now)).length;
  return (
    <div className="flex flex-col gap-3">
      {plans.length > 1 && (
        <Segmented
          label="Which plan"
          wrap
          value={value.plan}
          options={plans.map((p) => ({ value: p.id, label: p.label }))}
          onChange={(plan) => onChange({ plan, skipped: [] })}
        />
      )}
      <div className="flex flex-col">
        {slots.map((s, i) => {
          if (gone(s, when, now)) return null;
          const at = placed(s, when);
          const here = taken.some((r) => r.local_date === at.date && r.local_time === at.time);
          return (
            <label
              key={`${value.plan}${i}`}
              className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line py-1.5 last:border-b-0 has-disabled:cursor-default has-disabled:text-stone"
            >
              <input
                type="checkbox"
                checked={here || !value.skipped.includes(i)}
                disabled={here}
                onChange={() =>
                  onChange({
                    ...value,
                    skipped: value.skipped.includes(i)
                      ? value.skipped.filter((x) => x !== i)
                      : [...value.skipped, i],
                  })
                }
                className="size-5 shrink-0 accent-plum"
              />
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">
                  {longDate(at.date)}, {time12(at.time)}
                </span>
                <span className="text-support text-stone">
                  {awayFromDay(s.day_offset)}.{" "}
                  {here
                    ? "Already has a chapter"
                    : s.kinds.map((k) => KIND_NAMES[k as Kind].name).join(", ")}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {passed > 0 && (
        <p className="m-0 text-support text-stone">
          {passed === 1 ? "One earlier day has" : `${passed} earlier days have`} already gone by.
        </p>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";

import { cx, Field, Para, Select } from "@/components/ui/kit";
import { zoneOptions } from "../editor/plan-panels";
import { TIMES, whenWords } from "./guide";

type When = { date: string; time: string; zone: string };

/** The day and the hour, asked in plain words, with the answer said back. */
export function DayFields({
  value,
  onChange,
  partner,
  dateFixed,
  timeFixed,
}: {
  value: When;
  onChange: (w: When) => void;
  partner: string;
  /** Kept by a calendar event. */
  dateFixed?: boolean;
  timeFixed?: boolean;
}) {
  const usual = TIMES.some((t) => t.value === value.time);
  const [other, setOther] = useState(!usual);
  const [abroad, setAbroad] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      {!dateFixed && (
        <Field
          label="Day"
          name="date"
          type="date"
          value={value.date}
          onChange={(e) => e.target.value && onChange({ ...value, date: e.target.value })}
        />
      )}
      {!timeFixed && (
        <div role="group" aria-label="What time" className="grid grid-cols-4 gap-2">
          {[...TIMES, { value: "other", label: "Other" }].map(({ value: time, label }) => {
            const on = other ? time === "other" : value.time === time;
            return (
              <button
                key={time}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setOther(time === "other");
                  if (time !== "other") onChange({ ...value, time });
                }}
                className={cx(
                  "press min-h-11 rounded-full text-[14px] font-semibold",
                  on
                    ? "bg-plum text-surface"
                    : "bg-surface text-ink ring-1 ring-inset ring-edge/60",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      {!timeFixed && other && (
        <Field
          label="Time"
          name="time"
          type="time"
          value={value.time}
          onChange={(e) => e.target.value && onChange({ ...value, time: e.target.value })}
        />
      )}
      <Para size="support">
        {partner} can open it on {whenWords(value.date, value.time, value.zone)}. Until then it
        stays hidden.
      </Para>
      {!dateFixed &&
        (abroad ? (
          <Select
            label="Time zone"
            name="zone"
            value={value.zone}
            options={zoneOptions(value.zone)}
            onChange={(e) => onChange({ ...value, zone: e.target.value })}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAbroad(true)}
            className="press -my-2 min-h-11 self-start text-support font-semibold text-plum"
          >
            Is {partner} in another time zone?
          </button>
        ))}
    </div>
  );
}

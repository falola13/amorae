"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/kit";
import { amount, parseValue } from "../ideas";

/**
 * The number for a count or log day: a box, the unit beside it, and Save. A count day shows how
 * far it is ("5 / 8 glasses") above; a log day just takes the number. Mount it with a `key` of
 * the saved value so a refresh from the server starts the box over from what was kept.
 */
export function DayValueInput({
  saved,
  unit,
  label,
  busy,
  onSave,
}: {
  saved?: number | null;
  unit: string;
  /** What a screen reader hears for the box: "Glasses for day 3". */
  label: string;
  busy?: boolean;
  onSave: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(saved != null ? String(saved) : "");
  const parsed = parseValue(text);
  const bad = text.trim() !== "" && parsed === null;
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed !== null) onSave(parsed);
      }}
    >
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={bad || undefined}
        placeholder="0"
        onChange={(e) => setText(e.target.value)}
        data-field
        className={`h-11 w-24 rounded-input border bg-surface px-3 text-[16px] text-ink focus:border-plum focus:ring-4 focus:ring-plum/15 ${bad ? "border-[1.5px] border-red" : "border-edge"}`}
      />
      {unit ? <span className="text-support font-semibold text-stone">{unit}</span> : null}
      <Button
        type="submit"
        variant="secondary"
        loading={busy}
        disabled={parsed === null || parsed === saved}
        aria-label={`Save ${amount(parsed ?? 0, unit)}`}
      >
        Save
      </Button>
    </form>
  );
}

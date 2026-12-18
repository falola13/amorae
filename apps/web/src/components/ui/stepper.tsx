"use client";

import { cx } from "./cx";

const btn =
  "press flex h-11 w-11 items-center justify-center rounded-full bg-paper text-[22px] font-semibold text-ink disabled:opacity-40";

/** A whole number with a minus and a plus either side. Every control is 44px, and the
 *  value is announced as a spinbutton so a screen reader hears "21 days", not "21". */
export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  suffix,
  className,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  /** Said after the number: "days". */
  suffix?: string;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <div className="text-support font-semibold text-stone">{label}</div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={`Fewer ${suffix ?? ""}`.trim()}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className={btn}
        >
          &minus;
        </button>
        <span
          role="spinbutton"
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuetext={suffix ? `${value} ${suffix}` : String(value)}
          className="min-w-16 text-center font-text text-section text-ink"
        >
          {value}
          {suffix ? <span className="ml-1.5 text-support text-stone">{suffix}</span> : null}
        </span>
        <button
          type="button"
          aria-label={`More ${suffix ?? ""}`.trim()}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className={btn}
        >
          +
        </button>
      </div>
    </div>
  );
}

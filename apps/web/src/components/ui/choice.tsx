"use client";

import { type ReactNode, useRef } from "react";
import { Icon } from "@/components/icons";
import { cx } from "./cx";
import { useGlide } from "./motion";

/* ---------- Choosing one of a few ---------- */

type Option<T> = { value: T; label: ReactNode };

/**
 * Tabs, for switching what a list shows: a soft track with a pill that glides
 * to the chosen one, leading edge first. The current tab is plum at a heavier
 * weight as well as sitting on the pill, so it never rests on colour alone.
 */
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const track = useRef<HTMLDivElement>(null);
  const pill = useGlide(track, index);
  return (
    <div
      ref={track}
      role="tablist"
      aria-label={label}
      // Scrolls sideways when the tabs outrun the screen, without a scrollbar.
      className={cx(
        "relative flex gap-0.5 overflow-x-auto rounded-full bg-paper p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 rounded-full bg-surface shadow-lift"
        style={pill}
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            data-glide
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cx(
              "press relative inline-flex h-10 shrink-0 grow items-center justify-center rounded-full px-3.5 text-[15px] transition-colors duration-200",
              on ? "font-[800] text-plum" : "font-semibold text-stone",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A segmented choice (a radiogroup), for picking one of two to six short
 * options in a form. Every segment is 44px tall. The chosen one is filled
 * with ink and carries a check, so it reads without colour.
 *
 * `wrap` lets a longer set (the journal's five kinds) flow onto a second line
 * with segments sized to their words, instead of squeezing them equal.
 */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled,
  wrap,
  className,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(
        "flex gap-[3px] rounded-[22px] bg-paper p-[3px]",
        wrap && "flex-wrap",
        disabled && "opacity-55",
        className,
      )}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cx(
              "press flex h-11 min-w-11 grow items-center justify-center gap-1.5 whitespace-nowrap rounded-[19px] px-3 text-[15px] transition-colors duration-200",
              wrap ? "basis-auto" : "basis-0",
              on ? "bg-surface font-bold text-plum shadow-lift" : "font-semibold text-ink",
            )}
          >
            {on ? <Icon name="check" size={16} strokeWidth={2.2} /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

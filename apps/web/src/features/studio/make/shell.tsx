"use client";

import type { ReactNode } from "react";

import { Button, cx } from "@/components/ui/kit";
import { useKeyboardOpen } from "@/lib/hooks/use-keyboard-open";
import { IconButton } from "../editor/controls";
import { STEPS, STEP_TITLES, type StepName } from "./guide";

/** Where they are: one thing at a time, and how many are left. */
export function StepHeader({
  step,
  onBack,
  note,
  trouble,
  trailing,
}: {
  step: StepName;
  onBack: () => void;
  /** "Saved", and when it isn't. */
  note?: string;
  trouble?: boolean;
  trailing?: ReactNode;
}) {
  const at = STEPS.indexOf(step);
  const typing = useKeyboardOpen();
  return (
    <header
      className={cx(
        "shrink-0 bg-bg px-2 lg:mx-auto lg:w-full lg:max-w-[1040px]",
        !typing && "pb-2.5",
      )}
    >
      <div className="flex min-h-14 items-center gap-1">
        <IconButton icon="left" label="Back" onClick={onBack} />
        <div className="min-w-0 grow">
          <h1 className="m-0 truncate font-text text-[21px] font-[500] leading-tight">
            {STEP_TITLES[step]}
          </h1>
          <p className="m-0 flex gap-2 text-[13px] font-medium text-stone">
            <span>
              Step {at + 1} of {STEPS.length}
            </span>
            {note && (
              <span role="status" className={cx(trouble && "text-red")}>
                {note}
              </span>
            )}
          </p>
        </div>
        {trailing}
      </div>
      <div className={cx("flex gap-1.5 px-3", typing && "hidden")} aria-hidden="true">
        {STEPS.map((s, i) => (
          <span
            key={s}
            className={cx("h-1 flex-1 rounded-full", i <= at ? "bg-plum" : "bg-edge/60")}
          />
        ))}
      </div>
    </header>
  );
}

/** The step's picture on top, what changes it underneath, and the way on. */
export function StepBody({
  live,
  view,
  next,
  onNext,
  children,
}: {
  live: ReactNode;
  /** Which part of the step is showing; a new one starts at the top. */
  view?: string;
  next?: string;
  onNext?: () => void;
  children: ReactNode;
}) {
  const typing = useKeyboardOpen();
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[1040px] lg:flex-row lg:gap-10 lg:px-5 lg:py-6">
      <div
        className={cx(
          "flex shrink-0 items-center justify-center px-5 lg:flex-1",
          typing ? "pb-2.5" : "pb-4 pt-2",
        )}
      >
        {live}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col rounded-t-sheet bg-surface shadow-nav lg:rounded-card">
        <div
          key={view}
          className={cx(
            "flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5",
            typing ? "py-3" : "pb-6 pt-5",
          )}
        >
          {children}
        </div>
        {next && onNext && !typing && (
          <div className="shrink-0 border-t border-line px-5 pb-safe pt-3">
            <Button onClick={onNext}>{next}</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** How tall the picture is: less of it while the keyboard has half the screen. */
export const LIVE =
  "h-[min(calc((100dvh-var(--kb,0px)-var(--kb-top,0px))*0.38),400px)] [@media(max-height:460px)]:h-[30dvh] lg:h-[min(72dvh,620px)]";
export const LIVE_TALL = "h-[min(44dvh,470px)] lg:h-[min(72dvh,620px)]";

/** A few choices in a row, for moving between parts of one step. */
export function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-5 flex shrink-0 gap-2 overflow-x-auto px-5 [scrollbar-width:none]"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "press min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold",
            o.value === value ? "bg-plum text-surface" : "bg-paper text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** One of several things to pick, as a whole tile to tap. */
export function Tile({
  on,
  name,
  about,
  raised,
  onPick,
}: {
  on: boolean;
  /** On the page itself rather than on a sheet. */
  raised?: boolean;
  name: string;
  about?: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className={cx(
        "press flex min-h-[64px] flex-col justify-center rounded-[18px] px-4 py-2.5 text-left",
        on ? "bg-plum text-surface" : raised ? "bg-surface text-ink" : "bg-paper text-ink",
      )}
    >
      <span className="text-[16px] font-semibold leading-tight">{name}</span>
      {about && (
        <span className={cx("mt-0.5 text-[13px] leading-snug", on ? "text-surface" : "text-stone")}>
          {about}
        </span>
      )}
    </button>
  );
}

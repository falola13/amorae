"use client";

import type { ReactNode } from "react";

import { longDate, time12 } from "@/lib/dates";
import type { Release } from "../schemas";
import { useEditing } from "./context";
import { IconButton } from "./controls";

/** The inside of the panel: what it is, a way out, and room to scroll. */
export function Frame({
  title,
  onBack,
  view,
  resting,
  children,
}: {
  title: string;
  /** Where it was opened from, when that was another panel. */
  onBack?: () => void;
  /** Which of its views is showing; a new one starts at the top. */
  view?: string;
  /** Nothing to close. */
  resting?: boolean;
  children: ReactNode;
}) {
  const { show } = useEditing();
  return (
    <>
      <div className="flex min-h-14 shrink-0 items-center gap-1 border-b border-line pl-5 pr-2">
        {onBack && (
          <span className="-ml-4">
            <IconButton icon="left" label="Back" onClick={onBack} />
          </span>
        )}
        <h2 className="m-0 min-w-0 grow truncate font-text text-[20px] font-[500]">{title}</h2>
        {!resting && <IconButton icon="x" label="Close" onClick={() => show(null)} />}
      </div>
      <div
        key={view}
        className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto overscroll-contain px-5 pb-8 pt-5"
      >
        {children}
      </div>
    </>
  );
}

export const whenOf = (r: { local_date: string; local_time: string }) =>
  `${longDate(r.local_date)}, ${time12(r.local_time)}`;
/** A chapter by its name, or by when it opens when it has none. */
export const nameOf = (r: Release) => r.label || longDate(r.local_date);

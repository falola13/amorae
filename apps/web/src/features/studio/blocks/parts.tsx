"use client";

import { useId, useState, type ReactNode } from "react";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import s from "../renderer/studio.module.css";
import type { Kind, PropsOf } from "./content";

export type ViewProps<K extends Kind> = { p: PropsOf<K>; variant: string };

/** Something folded shut until it is tapped. Open, it stays open. */
export function Unfold({
  label,
  action,
  sealed,
  children,
}: {
  label: string;
  action: string;
  /** Held shut with wax. */
  sealed?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      {!open && (
        <div className="flex flex-col items-center gap-5 py-6 text-center">
          <p className={cx(s.head, s.heading)}>{label}</p>
          {sealed && (
            // eslint-disable-next-line @next/next/no-img-element -- one small still, already its size
            <img src="/occasion/wax.webp" alt="" className="size-24 rounded-full object-cover" />
          )}
          <button
            type="button"
            className={s.button}
            aria-expanded={false}
            aria-controls={id}
            onClick={() => setOpen(true)}
          >
            {action}
          </button>
        </div>
      )}
      <div className={s.fold} data-open={open} id={id} inert={!open} aria-live="polite">
        <div>{open && children}</div>
      </div>
    </div>
  );
}

/** Back and on through a small set, and where you are in it. */
export function Turn({
  at,
  of,
  what,
  onGo,
}: {
  at: number;
  of: number;
  what: string;
  onGo: (to: number) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-3">
      <button
        type="button"
        className={cx(s.button, s.quiet, s.icon)}
        disabled={at === 0}
        aria-label={`Previous ${what}`}
        onClick={() => onGo(at - 1)}
      >
        <Icon name="left" size={20} />
      </button>
      <span className={cx(s.note, "min-w-16 text-center tabular-nums")} aria-live="polite">
        {at + 1} of {of}
      </span>
      <button
        type="button"
        className={cx(s.button, s.quiet, s.icon)}
        disabled={at === of - 1}
        aria-label={`Next ${what}`}
        onClick={() => onGo(at + 1)}
      >
        <Icon name="right" size={20} />
      </button>
    </div>
  );
}

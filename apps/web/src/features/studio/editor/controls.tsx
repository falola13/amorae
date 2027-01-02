"use client";

import { useId, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/icons";
import { cx } from "@/components/ui/kit";

// The editor's own small controls: closer together than a page's fields,
// because they sit beside the thing they change.

const BOX =
  "w-full rounded-input border border-edge bg-surface text-[16px] text-ink focus:border-plum focus:ring-4 focus:ring-plum/15 disabled:opacity-60";

type Typed = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  hint?: string;
  placeholder?: string;
  disabled?: boolean;
};

export function Line({
  label,
  value,
  onChange,
  max,
  hint,
  type = "text",
  ...rest
}: Typed & { type?: "text" | "date" | "time"; min?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-support font-semibold text-stone">
        {label}
      </label>
      <input
        id={id}
        data-field
        type={type}
        value={value}
        maxLength={max}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cx(BOX, "h-12 px-3.5")}
        {...rest}
      />
      {hint && (
        <p id={`${id}-hint`} className="m-0 text-support text-stone">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Area({
  label,
  value,
  onChange,
  max,
  hint,
  rows = 4,
  ...rest
}: Typed & { rows?: number }) {
  const id = useId();
  const left = max === undefined ? Infinity : max - value.length;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-support font-semibold text-stone">
        {label}
      </label>
      <textarea
        id={id}
        data-field
        value={value}
        rows={rows}
        maxLength={max}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
        // Grows with the words, so a long letter isn't written through a slot.
        // Growing ignores `rows`, so the height it starts from is said again here.
        style={{ minHeight: `calc(${rows}lh + 26px)` }}
        className={cx(
          BOX,
          "max-h-[50dvh] resize-none px-3.5 py-3 font-text [field-sizing:content]",
        )}
        {...rest}
      />
      {(hint || left < 100) && (
        <p id={`${id}-hint`} className="m-0 text-support text-stone">
          {left < 100 ? `${left} characters left` : hint}
        </p>
      )}
    </div>
  );
}

export function Pick<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="shrink-0 text-[15px] font-medium">
        {label}
      </label>
      <span className="relative min-w-0 max-w-[68%]">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as T)}
          className={cx(BOX, "h-11 appearance-none truncate pl-3.5 pr-9 !text-[16px]")}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon
          name="down"
          size={16}
          className="pointer-events-none absolute right-3 top-3.5 text-stone"
        />
      </span>
    </div>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  tone = "ink",
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "ink" | "red";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "press inline-flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-30",
        tone === "red" ? "text-red" : "text-ink",
      )}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}

/** Two arrows that work with a thumb, a keyboard or a screen reader. */
export function Arrows({
  what,
  first,
  last,
  onMove,
}: {
  what: string;
  first: boolean;
  last: boolean;
  onMove: (by: 1 | -1) => void;
}) {
  return (
    <span className="flex shrink-0">
      <span className="flex rotate-90">
        <IconButton
          icon="left"
          label={`Move ${what} up`}
          disabled={first}
          onClick={() => onMove(-1)}
        />
      </span>
      <IconButton
        icon="down"
        label={`Move ${what} down`}
        disabled={last}
        onClick={() => onMove(1)}
      />
    </span>
  );
}

/** A small action inside a panel, sized to its words. */
export function Small({
  icon,
  children,
  onClick,
  disabled,
  tone = "plum",
}: {
  icon?: IconName;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "plum" | "red" | "filled";
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "press inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold disabled:opacity-45",
        tone === "filled"
          ? "bg-plum text-surface"
          : cx("bg-surface ring-1 ring-inset ring-line", tone === "red" ? "text-red" : "text-plum"),
      )}
    >
      {icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5">
      {title && <h3 className="m-0 font-text text-[19px] font-[500]">{title}</h3>}
      {children}
    </section>
  );
}

export function Note({
  tone = "quiet",
  children,
}: {
  tone?: "quiet" | "amber";
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "text-support",
        tone === "amber"
          ? "flex flex-col gap-2 rounded-input bg-amber-tint px-3.5 py-3 text-amber"
          : "text-stone",
      )}
    >
      {children}
    </div>
  );
}

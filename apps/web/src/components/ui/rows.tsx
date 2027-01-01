"use client";

import Link from "next/link";
import { type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { cx } from "./cx";

/* ---------- Rows and lists ---------- */

export function Row({
  href,
  icon,
  title,
  sub,
  trailing,
  onClick,
  last,
  className,
  children,
}: {
  href?: string;
  icon?: IconName;
  title: ReactNode;
  sub?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  last?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const inner = (
    <>
      {icon ? <Icon name={icon} size={22} className="text-stone" /> : null}
      <span className="flex min-w-0 grow flex-col gap-px">
        <span className="text-[16px] font-semibold text-ink">{title}</span>
        {sub ? <span className="text-support text-stone">{sub}</span> : null}
        {children}
      </span>
      {trailing ??
        (href || onClick ? <Icon name="right" size={18} className="text-stone" /> : null)}
    </>
  );
  const cls = cx(
    "press flex min-h-[62px] w-full items-center gap-3.5 py-2.5 text-left no-underline",
    !last && "border-b border-line",
    className,
  );
  if (href)
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  return <div className={cls}>{inner}</div>;
}

export function Section({
  label,
  children,
  className,
  trailing,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  trailing?: ReactNode;
}) {
  return (
    <section className={cx("flex flex-col gap-2.5", className)}>
      {/* Hearth: a small serif head, then the rows on one raised pebble. */}
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 font-text text-[20px] font-[500] tracking-[-0.01em] text-ink">
          {label}
        </h2>
        {trailing}
      </div>
      <div className="pebble px-[18px] py-1 [&>:last-child]:border-b-0">{children}</div>
    </section>
  );
}

export function StatusMark({
  done,
  size = 22,
  label,
}: {
  done: boolean;
  size?: number;
  label?: string;
}) {
  if (done) {
    return (
      <span
        role="img"
        aria-label={label ?? "Prayed"}
        className="flex shrink-0 items-center justify-center rounded-full bg-green-tint"
        style={{ width: size, height: size }}
      >
        <Icon name="check" size={size - 8} strokeWidth={2.2} className="text-green" />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={label ?? "Not yet prayed"}
      className="box-border shrink-0 rounded-full border-[1.5px] border-edge"
      style={{ width: size, height: size }}
    />
  );
}

export function Segments({
  total,
  done,
  color = "bg-plum",
  height = 4,
  className,
}: {
  total: number;
  done: number;
  color?: string;
  height?: number;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`${done} of ${total} prayed`}
      className={cx("flex gap-1", className)}
    >
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          // Only the plum ones are the season's to light (globals.css): where a
          // caller asked for its own colour, green for a week finished, that
          // colour means something of its own and is left alone.
          data-seg={i < done && color === "bg-plum" ? "done" : undefined}
          className={cx("grow basis-0 rounded-xs", i < done ? color : "bg-faint")}
          style={{ height }}
        />
      ))}
    </div>
  );
}

export function Bar({ pct, label }: { pct: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="h-[3px] overflow-hidden rounded-xs bg-faint"
    >
      <div
        className="h-full rounded-xs bg-plum transition-[width] duration-300"
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </div>
  );
}

export function Initial({
  letter,
  size = 28,
  photoUrl,
  name,
}: {
  letter: string;
  size?: number;
  /** A signed, unguessable photo URL. Falls back to the initial when absent. */
  photoUrl?: string | null;
  /** Alt text for the photo — the person's name, not the initial. */
  name?: string;
}) {
  if (photoUrl) {
    return (
      // Cloudinary already serves an optimised image; next/image would just add a redundant hop.
      // eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN
      <img
        src={photoUrl}
        alt={name ?? letter}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-plum-tint font-bold text-plum"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }}
    >
      {letter}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="press group flex h-11 w-[52px] shrink-0 items-center bg-transparent p-0"
    >
      {/* Off is the faint track with an edge ring (>=3:1), on is plum; the knob's
          side says the same thing, so the state never rests on colour. The knob
          stretches as it travels, like a drop of something thick. */}
      <span
        className={cx(
          "relative flex h-[30px] w-[52px] items-center rounded-full transition-colors duration-300",
          checked ? "bg-plum" : "bg-faint ring-1 ring-inset ring-edge",
        )}
      >
        <span
          className={cx(
            "absolute top-1 h-[22px] w-[22px] rounded-full bg-surface shadow-lift",
            // Two names for one stretch, so each flip restarts it without a remount.
            checked
              ? "left-[26px] animate-[knob-squash_.32s_cubic-bezier(.3,.7,.2,1)]"
              : "left-1 animate-[knob-squash-b_.32s_cubic-bezier(.3,.7,.2,1)]",
          )}
          style={{ transition: "left .32s cubic-bezier(.3,.7,.2,1.15)" }}
        />
      </span>
    </button>
  );
}
/** A labelled on/off preference: label left, Switch right. */
export function SwitchRow({
  label,
  checked,
  onChange,
  last,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  return (
    <div className={cx("flex min-h-14 items-center gap-4 py-2.5", !last && "border-b border-line")}>
      <span className="grow text-[16px] font-medium leading-snug">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** A compact settings row: icon, label, optional value and chevron. Links when given href, else a button. */
export function SettingRow({
  icon,
  label,
  value,
  href,
  onClick,
  tone = "ink",
  chevron = true,
  last,
  download,
}: {
  icon: IconName;
  label: string;
  value?: string;
  href?: string;
  download?: boolean;
  onClick?: () => void;
  tone?: "ink" | "red";
  chevron?: boolean;
  last?: boolean;
}) {
  const cls = cx(
    "press flex min-h-[54px] w-full items-center gap-3.5 py-2 text-left text-[16px] font-medium no-underline",
    tone === "red" ? "text-red" : "text-ink",
    !last && "border-b border-line",
  );
  const inner = (
    <>
      <Icon name={icon} size={22} className={tone === "red" ? "text-red" : "text-stone"} />
      <span className="grow">{label}</span>
      {value ? <span className="text-[15px] text-stone">{value}</span> : null}
      {chevron ? <Icon name="right" size={18} className="text-stone" /> : null}
    </>
  );
  // A file download must be a plain link: client-side navigation never saves a file.
  if (href && download)
    return (
      <a href={href} download className={cls}>
        {inner}
      </a>
    );
  if (href)
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  return <div className={cls}>{inner}</div>;
}

export function Checkbox({
  checked,
  onChange,
  todo = true,
  children,
}: {
  checked: boolean;
  /** A thing to do goes quiet once ticked; something agreed to does not. */
  todo?: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    // A real checkbox in its label, so a link in the words is its own control.
    <label
      className={cx(
        "press relative flex min-h-12 w-full cursor-pointer items-center gap-3.5 rounded-[10px] py-2 text-left text-[16px] font-medium leading-snug",
        "has-focus-visible:outline-2 has-focus-visible:outline-plum",
        checked && todo ? "text-stone" : "text-ink",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      {checked ? (
        <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] bg-green-tint">
          <Icon name="check" size={14} strokeWidth={2.2} className="text-green" />
        </span>
      ) : (
        <span className="box-border h-[22px] w-[22px] shrink-0 rounded-[7px] border-[1.5px] border-edge" />
      )}
      {children}
    </label>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { cx, useGlide } from "@/components/ui/kit";
import { SeasonStitch } from "@/features/season/decor";
import { useSeason } from "@/features/season/hooks";
import { NAV } from "./nav-items";

/** Hides while the on-screen keyboard is up (visualViewport shrinks). */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const check = () => setOpen(window.innerHeight - vv.height > 150);
    vv.addEventListener("resize", check);
    return () => vv.removeEventListener("resize", check);
  }, []);
  return open;
}

export function TabBar() {
  const path = usePathname();
  const hidden = useKeyboardOpen();
  const season = useSeason();
  const current = NAV.findIndex((t) => t.match(path));
  const track = useRef<HTMLDivElement>(null);
  const pill = useGlide(track, Math.max(0, current));
  if (hidden) return null;
  return (
    // Hearth: the bar floats a thumb's width above the foot of the screen, a
    // raised pebble with a soft pill that glides to the tab you chose.
    <div
      className="pointer-events-none sticky bottom-0 z-30 shrink-0 px-4 md:hidden"
      style={{ paddingBottom: "max(calc(var(--safe-bottom) + 6px), 18px)" }}
    >
      <nav
        aria-label="Primary"
        className="pointer-events-auto relative h-[68px] rounded-[34px] bg-surface shadow-nav"
      >
        {season ? (
          // Kept clear of the rounded ends, so the thread never runs off the pebble.
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-9 top-[4px] h-1">
            <SeasonStitch />
          </span>
        ) : null}
        <div ref={track} className="relative flex h-full px-1.5">
          {current >= 0 ? (
            <span
              aria-hidden="true"
              data-season-pill
              className="absolute inset-y-[9px] rounded-[25px] bg-plum-tint"
              style={pill}
            />
          ) : null}
          {NAV.map((t, i) => {
            const on = i === current;
            return (
              <Link
                key={t.href}
                data-glide
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={cx(
                  "press relative flex min-w-11 grow basis-0 flex-col items-center justify-center gap-[3px] text-[11px] tracking-[0.01em] no-underline",
                  on ? "font-[800] text-plum" : "font-semibold text-stone",
                )}
              >
                <Icon name={t.icon} size={22} strokeWidth={on ? 2 : 1.6} />
                <span>{t.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

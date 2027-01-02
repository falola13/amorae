"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useRef } from "react";

import { Icon, ThreadMark } from "@/components/icons";
import { cx, useGlide } from "@/components/ui/kit";
import { useKeyboardOpen } from "@/lib/hooks/use-keyboard-open";
import { useAddMenu } from "@/lib/store/add-menu";
import { NAV } from "./nav-items";

const TABS = NAV.filter((t) => !t.wide);
/** The add button sits in the middle, between the second tab and the third. */
const MIDDLE = TABS.length / 2;

/**
 * The phone's menu: a bar that floats a thumb's width above the foot of the
 * screen and swells in the middle to hold the add button. A dot glides to the tab
 * you chose.
 */
export function TabBar() {
  const path = usePathname();
  const hidden = useKeyboardOpen();
  const current = TABS.findIndex((t) => t.match(path));
  const track = useRef<HTMLDivElement>(null);
  const spot = useGlide(track, Math.max(0, current));
  return (
    <div
      // Unseen rather than taken away. Without the room it stands in, the page
      // gets shorter and the field being typed in slides under the keyboard.
      className={cx(
        "pointer-events-none sticky bottom-0 z-30 shrink-0 px-4 md:hidden",
        hidden && "invisible",
      )}
      style={{ paddingBottom: "max(calc(var(--safe-bottom) + 6px), 18px)" }}
    >
      <nav
        aria-label="Primary"
        // One shadow for the bar and its rise, which a box-shadow would leave out.
        className="pointer-events-auto relative h-[68px] rounded-[34px] bg-surface nav-shadow"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 120 19"
          className="pointer-events-none absolute bottom-[calc(100%-1px)] left-1/2 h-[19px] w-[120px] -translate-x-1/2 fill-surface"
        >
          <path d="M4 18C20 18 28 16.5 36 9.2A36 36 0 0 1 84 9.2C92 16.5 100 18 116 18V19H4Z" />
        </svg>
        <div ref={track} className="relative flex h-full px-1.5">
          {TABS.map((t, i) => {
            const on = i === current;
            return (
              <Fragment key={t.href}>
                {i === MIDDLE ? <AddButton /> : null}
                <Link
                  data-glide
                  href={t.href}
                  aria-current={on ? "page" : undefined}
                  className={cx(
                    "press relative flex min-w-11 grow basis-0 flex-col items-center gap-[3px] pt-[13px] text-[12px] leading-[16px] no-underline",
                    on ? "font-[800] text-plum" : "font-semibold text-stone",
                  )}
                >
                  <Icon name={t.icon} size={22} strokeWidth={on ? 2.1 : 1.6} />
                  <span className="whitespace-nowrap">{t.label}</span>
                </Link>
              </Fragment>
            );
          })}
          {current >= 0 ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[7px] flex justify-center"
              style={spot}
            >
              <span className="h-1 w-1 rounded-full bg-plum" />
            </span>
          ) : null}
        </div>
      </nav>
    </div>
  );
}

/** Raised above the tabs beside it: it starts something, where they go somewhere. */
function AddButton() {
  const show = useAddMenu((s) => s.show);
  return (
    <button
      type="button"
      aria-label="Add something"
      aria-haspopup="dialog"
      onClick={show}
      className="press relative flex min-w-[60px] grow basis-0 justify-center"
    >
      <span
        data-variant="primary"
        className="absolute -top-[10px] flex h-14 w-14 items-center justify-center rounded-full bg-plum text-surface"
      >
        <ThreadMark />
      </span>
    </button>
  );
}

"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import type { ThemeCore } from "@/lib/api/types";
import { useDialog } from "@/lib/hooks/use-dialog";

/** The year's artwork, whole and as it was made: never cropped, and nothing laid over it. */
export function Artwork({ theme, className }: { theme: ThemeCore; className?: string }) {
  const a = theme.artwork;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already sized, and must not be re-encoded
    <img
      src={a.url}
      alt={a.alt}
      width={a.width}
      height={a.height}
      className={cx("block h-auto w-full", className)}
    />
  );
}

/** The artwork on its page. Its small print is small on a phone, so a tap opens it to fill the screen. */
export function ArtworkToOpen({ theme }: { theme: ThemeCore }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="See the artwork larger"
        onClick={() => setOpen(true)}
        className="press block w-full overflow-hidden rounded-card shadow-pebble"
      >
        <Artwork theme={theme} />
      </button>
      {open
        ? createPortal(<Large theme={theme} onClose={() => setOpen(false)} />, document.body)
        : null}
    </>
  );
}

function Large({ theme, onClose }: { theme: ThemeCore; onClose: () => void }) {
  const ref = useDialog(true, onClose);
  const [near, setNear] = useState(false);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`${theme.title}, the artwork`}
      className="fixed inset-0 z-50 animate-fade bg-[#1f1c18]"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="press absolute right-3 top-[calc(var(--safe-top)+8px)] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-[#1f1c18] text-[#fbf7f0]"
      >
        <Icon name="x" size={22} />
      </button>
      <div className="h-full w-full overflow-auto overscroll-contain">
        <div
          className="flex min-h-full items-center justify-center"
          style={{ width: near ? "max(230vw, 100%)" : "100%" }}
        >
          <button
            type="button"
            aria-label={near ? "Show it whole" : "Look closer"}
            onClick={() => setNear((n) => !n)}
            className={cx("block", near ? "w-full cursor-zoom-out" : "cursor-zoom-in")}
            // Whole first: as wide as the screen, and never taller than it.
            style={near ? undefined : { width: "min(100vw, 100dvh)" }}
          >
            <Artwork theme={theme} />
          </button>
        </div>
      </div>
    </div>
  );
}

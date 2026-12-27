"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import { OnTop } from "@/features/anniversary/celebrate";

/*
 * The birthday's short films, and the full screen they play on. All are the
 * birthday photograph, moving: the gift coming undone ("gift"), the sealed
 * letter opening ("seal"), and the candle going out ("candle"). They are night scenes in either theme, so
 * everything set over them has its own colours rather than the tokens.
 *
 * A film is never in the way of what it introduces. Reduced motion, a phone
 * that won't autoplay, a slow connection or a missing file all end in the
 * same place: the last frame as a still, and the words on it.
 */

const FILMS = {
  /** The words come in behind the petal that crosses the lens. */
  gift: { src: "/occasion/gift.mp4", first: "/occasion/gift-first.webp", cue: 6 },
  /** The letter is out of its envelope and still rising. */
  seal: { src: "/occasion/seal.mp4", first: "/occasion/seal-first.webp", cue: 4.1 },
  /** The flame is out and the smoke is thinning. */
  candle: { src: "/occasion/candle-out.mp4", first: "/occasion/candle-first.webp", cue: 2.6 },
} as const;

const LAST = {
  gift: "/occasion/gift-last.webp",
  seal: "/occasion/seal-last.webp",
  candle: "/occasion/candle-last.webp",
} as const;

/** How long a film may take to get going before the still stands in for it. */
const STALL = 3500;

/**
 * One film, filling its parent. Holds its first frame until `playing`, and
 * calls `onCue` when the words should arrive (more than once is possible).
 */
export function Film({
  name,
  playing,
  onCue,
}: {
  name: keyof typeof FILMS;
  playing: boolean;
  onCue: () => void;
}) {
  const film = FILMS[name];
  const calm = useReducedMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const still = calm || failed;

  // The latest onCue without restarting the film when the parent re-renders.
  const cue = useRef(onCue);
  useEffect(() => {
    cue.current = onCue;
  }, [onCue]);

  useEffect(() => {
    if (!playing) return;
    if (still) {
      cue.current();
      return;
    }
    const el = video.current;
    const giveUp = () => setFailed(true);
    el?.play().catch(giveUp);
    const stalled = setTimeout(() => {
      if (!el || el.currentTime < 0.2) giveUp();
    }, STALL);
    // Whatever happens to the picture, the words are never kept waiting.
    const latest = setTimeout(() => cue.current(), film.cue * 1000 + STALL);
    return () => {
      clearTimeout(stalled);
      clearTimeout(latest);
    };
  }, [playing, still, film.cue]);

  return (
    <div
      aria-hidden="true"
      className={cx("occasion-film", name !== "gift" && "occasion-film--centred")}
    >
      {still ? (
        // eslint-disable-next-line @next/next/no-img-element -- a fixed local frame, already sized
        <img src={playing ? LAST[name] : film.first} alt="" />
      ) : (
        <video
          ref={video}
          src={film.src}
          poster={film.first}
          muted
          playsInline
          preload="auto"
          onTimeUpdate={(e) => {
            if (e.currentTarget.currentTime >= film.cue) cue.current();
          }}
          onEnded={() => cue.current()}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

/**
 * The dark full screen a film plays on. Takes the focus, closes on Escape
 * and holds the page behind it still.
 */
export function Stage({
  labelledBy,
  label,
  onClose,
  children,
}: {
  labelledBy?: string;
  label?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    root.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-label={label}
      className="fixed inset-0 z-50 flex animate-fade flex-col overflow-hidden bg-[#1f1c18] text-[#fbf7f0] outline-none"
    >
      {children}
    </div>
  );
}

/** The one thing to do on a stage: ivory paper, plum ink. */
export const STAGE_PRIMARY =
  "press min-h-[56px] w-full rounded-btn bg-[#fbf7f0] px-6 text-[17px] font-semibold text-[#5b2a4a]";
export const STAGE_TEXT = "press min-h-11 w-full text-[15px] font-semibold text-[#fbf7f0]";

/**
 * Something sealed, opening: the wax cracks, the letter slides out towards
 * you, and `children` (the words, on their paper) unfold over it. A tap
 * during the film goes straight to the words.
 */
export function SealReveal({
  label,
  onClose,
  action,
  children,
}: {
  label: string;
  onClose: () => void;
  /** The button under the words. */
  action: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Stage label={label} onClose={onClose}>
      <Film name="seal" playing onCue={() => setOpen(true)} />
      {open ? (
        <div className="relative flex grow flex-col overflow-y-auto">
          <div
            className="mx-auto flex w-full max-w-[560px] grow flex-col justify-center px-5 pb-6"
            style={{ paddingTop: "calc(var(--safe-top) + 28px)" }}
          >
            {children}
          </div>
          <div className="mx-auto w-full max-w-[560px] shrink-0 px-5 pb-safe">
            <button
              type="button"
              onClick={action.onClick}
              className={cx(STAGE_PRIMARY, "mb-4 animate-occasion-1")}
            >
              {action.label}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Skip to the words"
          className="absolute inset-0"
        />
      )}
    </Stage>
  );
}

/** SealReveal from inside a page, whose own movement would misplace it. */
export function SealRevealOnTop(props: Parameters<typeof SealReveal>[0]) {
  return (
    <OnTop>
      <SealReveal {...props} />
    </OnTop>
  );
}

/** The photographed envelope with its wax seal, to tap open. */
export function SealedLetter({
  title,
  note,
  onOpen,
}: {
  title: string;
  note: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="press block w-full overflow-hidden rounded-[18px] bg-[#1f1c18] p-0 text-left text-[#fbf7f0] shadow-[0_22px_44px_-26px_rgba(40,25,15,0.7)]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed local photograph, already sized */}
      <img
        src="/occasion/seal-card.webp"
        alt=""
        width={720}
        height={512}
        className="block h-auto w-full"
      />
      <span className="flex flex-col px-5 pb-5 pt-4">
        <span className="font-text text-[21px] italic leading-[1.3]">{title}</span>
        <span className="mt-1 text-[15px] font-semibold text-[#e9cdd9]">{note}</span>
      </span>
    </button>
  );
}

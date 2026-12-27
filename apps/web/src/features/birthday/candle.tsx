"use client";

import { useEffect, useRef, useState } from "react";

import { BareTextarea, cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import { useKeyboardInset } from "@/lib/hooks/use-keyboard-inset";
import { Film, Stage, STAGE_PRIMARY, STAGE_TEXT } from "./film";

/** How long the candle takes to blow out. */
const BREATH = 1600;
const WISH_MAX = 600;

/**
 * The end of the day. A candle, a wish, and a finger held on it until the
 * flame goes: the smoke rises, and it is goodnight. The wish can be written
 * down, to read again on the next birthday, or kept to themselves.
 *
 * `onWish` is called as the flame goes out. `failed` says it didn't keep.
 */
export function CandleEnd({
  name,
  onWish,
  onClose,
  failed = false,
}: {
  name: string;
  onWish: (text: string) => void;
  onClose: () => void;
  failed?: boolean;
}) {
  const calm = useReducedMotion();
  // Written with the keyboard up, the candle still has to be in reach.
  useKeyboardInset();
  const [stage, setStage] = useState<"lit" | "out" | "night">("lit");
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [holding, setHolding] = useState(false);
  const breath = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(breath.current), []);

  const lit = stage === "lit";
  const blowOut = () => {
    clearTimeout(breath.current);
    setHolding(false);
    setStage("out");
    onWish(text.trim());
  };
  const release = () => {
    clearTimeout(breath.current);
    setHolding(false);
  };
  const hold = {
    onPointerDown: () => {
      if (!lit) return;
      setHolding(true);
      clearTimeout(breath.current);
      breath.current = setTimeout(blowOut, BREATH);
    },
    onPointerUp: release,
    onPointerLeave: release,
    onPointerCancel: release,
    // A long press is the whole gesture here, not a request for a menu.
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  return (
    <Stage labelledBy="birthday-candle-h" onClose={onClose}>
      <Film
        name="candle"
        playing={!lit}
        onCue={() => setStage((s) => (s === "out" ? "night" : s))}
      />
      {/* The flame, burning for as long as they like: a loop over the film's first frame. */}
      {lit && !calm ? (
        <div aria-hidden="true" className="occasion-film occasion-film--centred">
          <video src="/occasion/candle-burn.mp4" autoPlay muted loop playsInline />
        </div>
      ) : null}
      {/* The room darkens as they hold, and comes back if they let go. */}
      <div
        aria-hidden="true"
        className={cx(
          "absolute inset-0 bg-[#0d0b09] transition-opacity ease-linear",
          holding ? "opacity-55" : "opacity-0",
        )}
        style={{ transitionDuration: `${holding ? BREATH : 300}ms` }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[#0d0b09] opacity-75 [mask-image:linear-gradient(to_top,#000_32%,transparent_60%)]"
      />
      {lit ? (
        <div aria-hidden="true" {...hold} className="absolute inset-0 touch-none select-none" />
      ) : null}

      <div
        className="pointer-events-none relative mx-auto flex w-full max-w-[480px] grow flex-col justify-end px-7 pb-safe"
        style={{ marginBottom: "var(--kb, 0px)" }}
      >
        {lit ? (
          <div className="pointer-events-auto flex flex-col pb-5 text-center">
            <h1
              id="birthday-candle-h"
              className="m-0 animate-occasion-1 font-text text-[38px] font-light leading-[1.08] tracking-[-0.02em] [overflow-wrap:anywhere]"
            >
              Make a wish, {name}.
            </h1>
            {writing ? (
              <div
                data-field-box
                className="mt-4 rounded-[18px] bg-[#fbf7f0] px-5 pb-3 pt-4 text-left [--color-ink:#2a1d22] [--color-stone:#7a6a5c] focus-within:ring-4 focus-within:ring-[#e9cdd9]/45"
              >
                <BareTextarea
                  label="Your wish"
                  hideLabel
                  autoFocus
                  value={text}
                  maxLength={WISH_MAX}
                  placeholder="This year, I wish…"
                  onChange={(e) => setText(e.target.value)}
                  className="min-h-[84px] text-[18px] leading-[1.5] text-[#2a1d22]"
                />
              </div>
            ) : null}
            <p className="m-0 mt-3 animate-occasion-2 font-text text-[18px] italic leading-[1.45] text-[#e6dccf]">
              {writing
                ? "Only you will ever read it, on your next birthday."
                : "Then hold the candle until it goes out."}
            </p>
            <div className="mt-6 flex animate-occasion-3 flex-col gap-1">
              <button
                type="button"
                {...hold}
                // A keyboard or a screen reader presses once; a finger has to hold.
                onClick={(e) => {
                  if (e.detail === 0) blowOut();
                }}
                className={cx(STAGE_PRIMARY, "relative touch-none select-none overflow-hidden")}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 origin-left bg-[#e9cdd9] transition-transform ease-linear"
                  style={{
                    transform: `scaleX(${holding ? 1 : 0})`,
                    transitionDuration: `${holding ? BREATH : 200}ms`,
                  }}
                />
                <span className="relative">{holding ? "Keep holding" : "Hold to blow it out"}</span>
              </button>
              {writing ? null : (
                <button type="button" onClick={() => setWriting(true)} className={STAGE_TEXT}>
                  Write it down first
                </button>
              )}
              <button type="button" onClick={onClose} className={STAGE_TEXT}>
                Not yet
              </button>
            </div>
          </div>
        ) : stage === "night" ? (
          <div className="pointer-events-auto flex flex-col pb-5 text-center">
            <h1
              id="birthday-candle-h"
              className="m-0 animate-occasion-1 font-text text-[40px] font-light italic leading-[1.08] tracking-[-0.02em] [overflow-wrap:anywhere]"
            >
              Goodnight, {name}.
            </h1>
            <p
              aria-live="polite"
              className="m-0 mt-3 animate-occasion-2 font-text text-[19px] leading-[1.45] text-[#e6dccf]"
            >
              {failed
                ? "Your wish didn’t keep. You may be offline."
                : text.trim()
                  ? "Your wish is sealed until your next birthday."
                  : "Your wish is yours alone."}
            </p>
            <div className="mt-7 flex animate-occasion-3 flex-col gap-1">
              {failed ? (
                <button type="button" onClick={() => onWish(text.trim())} className={STAGE_PRIMARY}>
                  Try again
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className={failed ? STAGE_TEXT : STAGE_PRIMARY}
              >
                Goodnight
              </button>
            </div>
          </div>
        ) : (
          <h1 id="birthday-candle-h" className="sr-only">
            The candle is out
          </h1>
        )}
      </div>
    </Stage>
  );
}

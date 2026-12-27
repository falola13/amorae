"use client";

import { useEffect, useRef, useState } from "react";

import { BareTextarea, cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import { useKeyboardInset } from "@/lib/hooks/use-keyboard-inset";
import { Film, Stage, STAGE_PRIMARY, STAGE_TEXT } from "./film";
import { WaxSeal } from "./surprises";

/** How long the candle takes to blow out. */
const BREATH = 1600;
const WISH_MAX = 600;

/**
 * The end of the day. A candle, a wish, and a finger held on it until the
 * flame goes: the smoke rises, and there is a page for the wish, if they want
 * one. Written down, it is sealed until the next birthday; left blank, it is
 * theirs alone. Nothing is asked of them while the candle is still lit.
 *
 * `onWish` is called with "" as the flame goes out, and again with the words
 * if they write any. `failed` says the last one didn't keep. `after` is for
 * coming back later that night: the candle is already out, the page is open.
 */
export function CandleEnd({
  name,
  onWish,
  onClose,
  failed = false,
  after = false,
}: {
  name: string;
  onWish: (text: string) => void;
  onClose: () => void;
  failed?: boolean;
  after?: boolean;
}) {
  const calm = useReducedMotion();
  // The page has to stay above the keyboard.
  useKeyboardInset();
  const [stage, setStage] = useState<"lit" | "out" | "page" | "goodnight">(after ? "page" : "lit");
  const [text, setText] = useState("");
  const [holding, setHolding] = useState(false);
  const breath = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(breath.current), []);

  const lit = stage === "lit";
  const wish = text.trim();
  // A blank one that didn't reach the server is nothing to worry them with.
  const unkept = failed && wish !== "";
  const blowOut = () => {
    clearTimeout(breath.current);
    setHolding(false);
    setStage("out");
    onWish("");
  };
  const seal = () => {
    setStage("goodnight");
    onWish(wish);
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
      {after ? (
        <div aria-hidden="true" className="occasion-film occasion-film--centred">
          {/* eslint-disable-next-line @next/next/no-img-element -- the film's last frame, already sized */}
          <img src="/occasion/candle-last.webp" alt="" />
        </div>
      ) : (
        <Film
          name="candle"
          playing={!lit}
          onCue={() => setStage((s) => (s === "out" ? "page" : s))}
        />
      )}
      {/* The flame, burning for as long as they like: a loop over the film's first frame. */}
      {lit && !calm ? (
        <div aria-hidden="true" className="occasion-film occasion-film--centred">
          <video src="/occasion/candle-burn.mp4" autoPlay muted loop playsInline />
        </div>
      ) : null}
      {/* The room darkens as they hold, and comes back if they let go. It goes
          quiet again behind the page, so only the words are lit. */}
      <div
        aria-hidden="true"
        className={cx(
          "absolute inset-0 bg-[#0d0b09] transition-opacity ease-linear",
          stage === "page"
            ? "opacity-70"
            : stage === "goodnight"
              ? "opacity-45"
              : holding
                ? "opacity-55"
                : "opacity-0",
        )}
        style={{
          transitionDuration: `${after || stage === "page" || stage === "goodnight" ? 900 : holding ? BREATH : 300}ms`,
        }}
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
            <p className="m-0 mt-3 animate-occasion-2 font-text text-[18px] italic leading-[1.45] text-[#e6dccf]">
              Close your eyes and think it. Then hold the candle until it goes out.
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
              <button type="button" onClick={onClose} className={STAGE_TEXT}>
                Not yet
              </button>
            </div>
          </div>
        ) : stage === "page" ? (
          <form
            className="pointer-events-auto flex flex-col pb-5 text-center"
            onSubmit={(e) => {
              e.preventDefault();
              if (wish) seal();
            }}
          >
            <h1
              id="birthday-candle-h"
              className="m-0 animate-occasion-1 font-text text-[31px] font-light leading-[1.12] tracking-[-0.02em] [overflow-wrap:anywhere]"
            >
              What did you wish for?
            </h1>
            <p className="m-0 mt-2.5 animate-occasion-2 text-balance font-text text-[18px] italic leading-[1.45] text-[#e6dccf]">
              Write it down and it stays sealed until your next birthday. Only you will read it.
            </p>
            <div
              data-field-box
              className="mt-5 animate-occasion-3 rounded-[18px] bg-[#fbf7f0] px-5 pb-3 pt-4 text-left [--color-ink:#2a1d22] [--color-stone:#7a6a5c] focus-within:ring-4 focus-within:ring-[#e9cdd9]/45"
            >
              <BareTextarea
                label="Your wish"
                hideLabel
                value={text}
                maxLength={WISH_MAX}
                placeholder="This year, I wish…"
                onChange={(e) => setText(e.target.value)}
                className="min-h-[84px] text-[18px] leading-[1.5] text-[#2a1d22]"
              />
            </div>
            <div className="mt-5 flex animate-occasion-4 flex-col gap-1">
              <button
                type="submit"
                disabled={!wish}
                className={cx(STAGE_PRIMARY, "transition-opacity", !wish && "opacity-45")}
              >
                Seal my wish
              </button>
              <button
                type="button"
                onClick={() => {
                  setText("");
                  setStage("goodnight");
                }}
                className={STAGE_TEXT}
              >
                Keep it to myself
              </button>
            </div>
          </form>
        ) : stage === "goodnight" ? (
          <div className="pointer-events-auto flex flex-col pb-5 text-center">
            {unkept || !wish ? null : (
              // The wax comes down on it.
              <span className="mx-auto mb-5 block animate-pop">
                <WaxSeal size={92} />
              </span>
            )}
            <h1
              id="birthday-candle-h"
              className="m-0 animate-occasion-2 font-text text-[40px] font-light italic leading-[1.08] tracking-[-0.02em] [overflow-wrap:anywhere]"
            >
              {unkept ? "It didn’t keep." : `Goodnight, ${name}.`}
            </h1>
            <p
              aria-live="polite"
              className="m-0 mt-3 animate-occasion-3 font-text text-[19px] leading-[1.45] text-[#e6dccf]"
            >
              {unkept
                ? "You may be offline. Your words are still here."
                : wish
                  ? "Your wish is sealed until your next birthday."
                  : "Your wish is yours alone."}
            </p>
            <div className="mt-7 flex animate-occasion-4 flex-col gap-1">
              {unkept ? (
                <button type="button" onClick={() => onWish(wish)} className={STAGE_PRIMARY}>
                  Try again
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className={unkept ? STAGE_TEXT : STAGE_PRIMARY}
              >
                {unkept ? "Not now" : "Goodnight"}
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

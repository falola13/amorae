"use client";

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { cx } from "./cx";

/* ---------- Hearth's motion ----------
   Small, tactile movements tied to a real moment: a number counting into
   place, a heart filling when you've prayed, a sealed answer opening. Every
   one of them lands in its finished state at once when the phone asks for
   reduced motion, and none of them hides content until it plays. */

const CALM = "(prefers-reduced-motion: reduce)";

/** True when the phone asks for less motion. Follows the setting live. */
export function useReducedMotion() {
  return useSyncExternalStore(
    (l) => {
      const mq = window.matchMedia(CALM);
      mq.addEventListener("change", l);
      return () => mq.removeEventListener("change", l);
    },
    () => window.matchMedia(CALM).matches,
    () => true,
  );
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A pill that glides under the chosen item of a row (tabs, the tab bar). The
 * leading edge moves first and the trailing edge catches up, so it reads as
 * travelling rather than teleporting. Measured, so items may differ in width:
 * mark each item with `data-glide` inside the `track` element.
 */
export function useGlide(track: RefObject<HTMLElement | null>, index: number) {
  const prev = useRef(index);
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 });
  const calm = useReducedMotion();

  useIso(() => {
    const parent = track.current;
    if (!parent) return;
    const measure = () => {
      const el = parent.querySelectorAll<HTMLElement>("[data-glide]")[index];
      // Hidden (the keyboard is up, or a wider screen has its own menu) it
      // measures nothing, which would stretch the pill across the whole bar.
      if (!el || el.offsetWidth === 0) return;
      const left = el.offsetLeft;
      const right = parent.scrollWidth - (el.offsetLeft + el.offsetWidth);
      const forward = index >= prev.current;
      const ease = "cubic-bezier(.3,.7,.2,1)";
      setStyle({
        left,
        right,
        opacity: 1,
        transition: calm
          ? "none"
          : `left .34s ${ease} ${forward ? ".07s" : "0s"}, right .34s ${ease} ${forward ? "0s" : ".07s"}`,
      });
      prev.current = index;
    };
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [index, calm, track]);

  return style;
}

/** Digits that roll into place like an odometer, each a beat after the last. */
export function Odometer({ value, className }: { value: number | string; className?: string }) {
  const text = String(value);
  const calm = useReducedMotion();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (calm) return;
    const t = setTimeout(() => setOn(true), 120);
    return () => clearTimeout(t);
  }, [calm]);
  const shown = calm || on;
  return (
    <span className={cx("inline-flex tabular", className)} role="text" aria-label={text}>
      {text.split("").map((ch, i) => {
        const d = Number.parseInt(ch, 10);
        if (Number.isNaN(d)) {
          return (
            <span key={i} aria-hidden="true">
              {ch === " " ? "\u00a0" : ch}
            </span>
          );
        }
        return (
          <span
            key={i}
            aria-hidden="true"
            className="inline-block h-[1.1em] overflow-hidden leading-[1.1]"
          >
            <span
              className="flex flex-col"
              style={{
                transform: `translateY(${shown ? -d * 1.1 : 0}em)`,
                transition: calm ? "none" : `transform 1.4s cubic-bezier(.2,.8,.15,1) ${i * 0.12}s`,
              }}
            >
              {DIGITS.map((n) => (
                <span key={n} className="h-[1.1em]">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const HEART =
  "M12 20.5s-7.5-4.6-7.5-10.1A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1z";

/**
 * A heart that fills like a glass when `full` turns true: the ember rises,
 * sloshes twice, and settles. `level` (0 to 1) fills it part of the way, the
 * first of it already above the narrow point, where it wouldn't show.
 * `outline` is the empty heart's stroke colour.
 */
export function LiquidHeart({
  full,
  level = full ? 1 : 0,
  size = 26,
  outline = "currentColor",
}: {
  full: boolean;
  level?: number;
  size?: number;
  outline?: string;
}) {
  const id = `lh${useId().replace(/:/g, "")}`;
  const calm = useReducedMotion();
  // It sloshes when some has just been poured in: the moment `level` rises here.
  const [sloshFrom, setSloshFrom] = useState<boolean | null>(null);
  const [prevLevel, setPrevLevel] = useState(level);
  if (prevLevel !== level) {
    setPrevLevel(level);
    setSloshFrom(level > prevLevel && !calm ? true : null);
  }
  const slosh = sloshFrom === true;
  useEffect(() => {
    if (!slosh) return;
    const t = setTimeout(() => setSloshFrom(null), 1900);
    return () => clearTimeout(t);
  }, [slosh]);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <defs>
        <clipPath id={id}>
          <path d={HEART} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <g
          style={{
            transform: `translateY(${level === 0 ? 17 : 12 * (1 - level)}px)`,
            transition: calm ? "none" : "transform 1.3s cubic-bezier(.3,.6,.2,1)",
          }}
        >
          <path
            d="M-14 7 Q-8 4.5 -2 7 T10 7 T22 7 T34 7 V30 H-14 Z"
            fill="var(--color-ember)"
            style={slosh ? { animation: "slosh .9s cubic-bezier(.45,0,.55,1) 2" } : undefined}
          />
        </g>
      </g>
      <path
        d={HEART}
        fill="none"
        stroke={full ? "var(--color-ember)" : outline}
        strokeWidth={1.7}
        style={{ transition: "stroke .5s" }}
      />
    </svg>
  );
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/**
 * Text that writes itself in: letters resolve left to right, with a few
 * scrambled ones running just ahead. Screen readers get the words at once.
 */
export function Decode({
  text,
  className,
  play = true,
}: {
  text: string;
  className?: string;
  play?: boolean;
}) {
  const calm = useReducedMotion();
  const still = !play || calm;
  const [n, setN] = useState(0);
  // A new text starts writing again from its first letter.
  const [seen, setSeen] = useState(text);
  if (seen !== text) {
    setSeen(text);
    setN(0);
  }
  useEffect(() => {
    if (still) return;
    let i = 0;
    const iv = setInterval(() => {
      i += 1.25;
      setN(Math.floor(i));
      if (i >= text.length) clearInterval(iv);
    }, 26);
    return () => clearInterval(iv);
  }, [text, still]);
  const at = still ? text.length : Math.min(n, text.length);
  let shown = text.slice(0, at);
  for (let k = at; k < Math.min(text.length, at + 5); k++) {
    shown += text[k] === " " ? " " : LETTERS[(k * 7 + at * 3) % 26];
  }
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}

/**
 * A word on split-flap tiles, like a departure board: each tile flips
 * through letters and lands, one after another.
 */
export function SplitFlap({
  text,
  className,
  tileClassName,
}: {
  text: string;
  className?: string;
  tileClassName?: string;
}) {
  const calm = useReducedMotion();
  const [ticks, setTick] = useState(0);
  const [seen, setSeen] = useState(text);
  if (seen !== text) {
    setSeen(text);
    setTick(0);
  }
  const tick = calm ? 999 : ticks;
  useEffect(() => {
    if (calm) return;
    let t = 0;
    const iv = setInterval(() => {
      t += 1;
      setTick(t);
      if (t > 8 + text.length * 2) clearInterval(iv);
    }, 55);
    return () => clearInterval(iv);
  }, [text, calm]);
  const pool = /\d/.test(text) ? "0123456789" : "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return (
    <span
      role="img"
      aria-label={text}
      className={cx("inline-flex gap-[3px] [perspective:300px]", className)}
    >
      {text.split("").map((ch, i) => {
        if (ch === " ") return <span key={i} aria-hidden="true" className="w-2" />;
        const done = tick >= 6 + i * 2;
        return (
          <span
            key={i}
            aria-hidden="true"
            className={cx(
              "relative grid place-items-center rounded-[6px] font-bold uppercase",
              tileClassName,
            )}
            style={!done && tick % 2 ? { animation: "flap-flip .09s linear" } : undefined}
          >
            {done ? ch : pool[(tick * 7 + i * 11) % pool.length]}
            <span className="absolute inset-x-0 top-1/2 h-px bg-black/25" />
          </span>
        );
      })}
    </span>
  );
}

/**
 * Folds its child away (height to nothing, fading and sliding a little) when
 * `open` turns false, so the list closes the gap instead of jumping.
 */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const calm = useReducedMotion();
  return (
    <div
      className="grid"
      style={{
        gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0,
        translate: open ? "0 0" : "-16px 0",
        transition: calm
          ? "none"
          : "grid-template-rows .38s cubic-bezier(.4,0,.2,1) .1s, opacity .2s, translate .25s",
      }}
      aria-hidden={!open || undefined}
      inert={!open || undefined}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/**
 * The wax seal on a sealed answer: the mark pressed in plum. When `broken`
 * turns true it cracks in two and the halves fall away.
 */
export function Seal({ broken, size = 56 }: { broken: boolean; size?: number }) {
  const calm = useReducedMotion();
  const [cracked, setCracked] = useState(false);
  // Sealed again (a new question): the seal comes back whole.
  if (!broken && cracked) setCracked(false);
  useEffect(() => {
    if (!broken || calm) return;
    const t = setTimeout(() => setCracked(true), 650);
    return () => clearTimeout(t);
  }, [broken, calm]);
  const gone = broken && (calm || cracked);
  if (gone) return null;
  const half = (side: "l" | "r") => ({
    clipPath: side === "l" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)",
    animation: broken
      ? `seal-${side === "l" ? "left" : "right"} .6s cubic-bezier(.5,0,.75,0) forwards`
      : undefined,
  });
  return (
    <span
      aria-hidden="true"
      className="relative block shrink-0"
      style={{ width: size, height: size }}
    >
      {(["l", "r"] as const).map((side) => (
        <span
          key={side}
          className="absolute inset-0 grid place-items-center rounded-full bg-plum text-surface shadow-[inset_0_0_0_4px_rgb(255_255_255/0.16)]"
          style={half(side)}
        >
          <svg width={size * 0.46} height={size * 0.46} viewBox="0 0 24 24">
            <g fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <path d="M4.64 16.25A8.5 8.5 0 0 1 12 3.5a3.5 3.5 0 0 1 0 7" />
              <path d="M19.36 7.75A8.5 8.5 0 0 1 12 20.5a3.5 3.5 0 0 1 0-7" />
            </g>
          </svg>
        </span>
      ))}
    </span>
  );
}

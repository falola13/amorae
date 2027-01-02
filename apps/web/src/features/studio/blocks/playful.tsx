"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import { useScope } from "../renderer/view";
import s from "../renderer/studio.module.css";
import { Unfold, type ViewProps } from "./parts";

// The blocks that answer a tap. None of them keeps or sends what was done.

function Sealed({
  p,
  variant,
  fallback,
  action,
}: ViewProps<"envelope"> & { fallback: string; action: string }) {
  const message = (
    <div className={s.sheet}>
      <p className={cx(s.quote, "text-center")}>{p.message}</p>
    </div>
  );
  return (
    <Unfold
      label={p.label || fallback}
      action={variant === "seal" ? "Break the seal" : action}
      sealed={variant === "seal"}
    >
      {message}
    </Unfold>
  );
}

export const Envelope = (props: ViewProps<"envelope">) => (
  <Sealed {...props} fallback="Something for you" action="Open it" />
);
export const Gift = (props: ViewProps<"gift">) => (
  <Sealed {...props} fallback="A gift" action="Unwrap it" />
);

export function Quiz({ p }: ViewProps<"quiz">) {
  const [answers, setAnswers] = useState<number[]>([]);
  const [at, setAt] = useState(0);
  if (p.questions.length === 0) return null;
  const right = p.questions.filter((q, i) => answers[i] === q.answer_index).length;
  if (at >= p.questions.length)
    return (
      <div className="flex flex-col items-center gap-5 text-center" aria-live="polite">
        <p className={cx(s.head, s.title)}>
          {right} of {p.questions.length}
        </p>
        <button
          type="button"
          className={cx(s.button, s.quiet)}
          onClick={() => {
            setAnswers([]);
            setAt(0);
          }}
        >
          Play again
        </button>
      </div>
    );
  const q = p.questions[at];
  const picked = answers[at];
  const answered = picked !== undefined;
  const last = at === p.questions.length - 1;
  return (
    <div className="flex flex-col gap-5">
      <p className={s.note}>
        Question {at + 1} of {p.questions.length}
      </p>
      <h3 className={cx(s.head, s.heading)}>{q.question}</h3>
      <div className="flex flex-col gap-2.5">
        {q.choices.map((choice, i) => {
          const state = !answered
            ? undefined
            : i === q.answer_index
              ? "right"
              : i === picked
                ? "wrong"
                : undefined;
          return (
            <button
              key={i}
              type="button"
              className={s.choice}
              data-state={state}
              disabled={answered}
              onClick={() => setAnswers((a) => Object.assign([...a], { [at]: i }))}
            >
              <span className="min-w-0">{choice}</span>
              {state === "right" && <Icon name="check" size={20} />}
            </button>
          );
        })}
      </div>
      <div className="flex min-h-12 items-center justify-between gap-3" aria-live="polite">
        {answered && (
          <>
            <p>
              {picked === q.answer_index
                ? "That’s right."
                : `It was ${q.choices[q.answer_index] ?? "another one"}.`}
            </p>
            <button type="button" className={s.button} onClick={() => setAt(at + 1)}>
              {last ? "See how you did" : "Next question"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Enough rubbed away to count as all of it. */
const CLEARED = 0.45;

export function Scratch({ p }: ViewProps<"scratch">) {
  const { look } = useScope();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  const { accent } = look.colors;

  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext("2d");
    if (!el || !pen || shown) return;
    const cover = () => {
      el.width = el.clientWidth;
      el.height = el.clientHeight;
      pen.globalCompositeOperation = "source-over";
      pen.fillStyle = accent;
      pen.fillRect(0, 0, el.width, el.height);
      pen.globalCompositeOperation = "destination-out";
    };
    cover();
    const watch = new ResizeObserver(cover);
    watch.observe(el);
    return () => watch.disconnect();
  }, [accent, shown]);

  const rub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.buttons === 0 && e.pointerType === "mouse") return;
    const pen = canvas.current?.getContext("2d");
    const box = canvas.current?.getBoundingClientRect();
    if (!pen || !box) return;
    pen.beginPath();
    pen.arc(e.clientX - box.left, e.clientY - box.top, 24, 0, Math.PI * 2);
    pen.fill();
  };
  const settle = () => {
    const el = canvas.current;
    const pen = el?.getContext("2d");
    if (!el || !pen || el.width === 0 || el.height === 0) return;
    const { data } = pen.getImageData(0, 0, el.width, el.height);
    let clear = 0;
    let seen = 0;
    for (let i = 3; i < data.length; i += 4 * 16) {
      seen++;
      if (data[i] === 0) clear++;
    }
    if (clear / seen > CLEARED) setShown(true);
  };

  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <p className={cx(s.head, s.heading)}>{p.label || "Scratch to see"}</p>
      <div className={cx(s.sheet, "relative w-full overflow-hidden")}>
        {/* Hidden from a screen reader until it is uncovered, like the rest. */}
        <p
          className={cx(s.quote, "grid min-h-32 place-content-center")}
          aria-hidden={!shown}
          aria-live="polite"
        >
          {p.message}
        </p>
        {!shown && (
          <canvas
            ref={canvas}
            aria-hidden
            className="absolute inset-0 size-full cursor-pointer touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              rub(e);
            }}
            onPointerMove={rub}
            onPointerUp={settle}
          />
        )}
      </div>
      {!shown && (
        <button type="button" className={cx(s.button, s.quiet)} onClick={() => setShown(true)}>
          Show it without scratching
        </button>
      )}
    </div>
  );
}

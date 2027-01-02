"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "@/components/ui/kit";
import { useReducedMotion } from "@/components/ui/motion";
import { Film } from "@/features/birthday/film";
import type { OpeningName } from "../registry";
import o from "./opening.module.css";

// What they undo before the first page. Each one waits for a tap, plays once,
// and hands over to the pages behind it. With less motion asked for, the tap
// goes straight there.

const FILM = { letter: "seal", gift: "gift", candle: "candle" } as const;
/** How long the two made here take, to the moment the page is uncovered. */
const LASTS = { card: 1700, print: 3600 } as const;
/** The film's last frame stays this long, so it isn't cut off. */
const LINGER = 900;
const LEAVES = 420;

const ASK: Record<Exclude<OpeningName, "none">, string> = {
  card: "Tap to open your card",
  letter: "Tap to open your letter",
  gift: "Tap to unwrap it",
  candle: "Make a wish, then tap",
  print: "Tap to develop it",
};

export function Opening({
  name,
  cover,
  inside,
  from,
  still,
  playing: asked = false,
  onDone,
}: {
  name: Exclude<OpeningName, "none">;
  /** Their own front page: the face of the card, or the picture in the print. */
  cover: ReactNode;
  /** What is seen in the card as it opens. */
  inside?: ReactNode;
  from?: string;
  still?: boolean;
  /** Starts by itself: the maker showing what was just picked. */
  playing?: boolean;
  onDone: () => void;
}) {
  const reduced = useReducedMotion();
  const calm = still || reduced;
  const [tapped, setTapped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const playing = asked || tapped;
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const [cued, setCued] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (calm) {
      done.current();
      return;
    }
    const film = name in FILM;
    if (film && !cued) return;
    const t = setTimeout(() => setLeaving(true), film ? LINGER : LASTS[name as "card" | "print"]);
    return () => clearTimeout(t);
  }, [playing, calm, name, cued]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => done.current(), LEAVES);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <div className={cx(o.opening, "occasion-boxed")} data-playing={playing} data-leaving={leaving}>
      {name === "card" && (
        <div className={o.room}>
          <div className={o.card}>
            <div className={o.page} inert>
              {inside}
            </div>
            <div className={o.cover} inert>
              <div className={o.face}>{cover}</div>
              <div className={o.back} />
            </div>
          </div>
        </div>
      )}
      {name === "print" && (
        <div className={o.room}>
          <div className={o.print} inert>
            <div className={o.picture}>{cover}</div>
          </div>
        </div>
      )}
      {(name === "letter" || name === "gift" || name === "candle") && (
        <Film name={FILM[name]} playing={playing} onCue={() => setCued(true)} />
      )}
      <button
        type="button"
        className={o.tap}
        aria-label={playing ? "Skip to what’s inside" : ASK[name]}
        onClick={() => (playing ? done.current() : setTapped(true))}
      >
        {!playing && (
          <span className={o.ask}>
            {from && <span className={o.from}>From {from}</span>}
            <span className={o.open}>{ASK[name]}</span>
          </span>
        )}
      </button>
    </div>
  );
}

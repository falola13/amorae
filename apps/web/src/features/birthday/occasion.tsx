"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { cx } from "@/components/ui/kit";
import { isTheDay } from "@/features/anniversary/derive";
import { useAnniversary } from "@/features/anniversary/hooks";
import { useOccasionTheme } from "@/features/anniversary/occasion";
import { LetterPaper } from "@/features/anniversary/sections";
import { useCouple } from "@/features/couple/hooks";
import type { BirthdayDay, SurprisesReceived } from "@/lib/api/types";
import { weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { ageWords, birthdayToday, giftLine, markOpeningSeen, openingSeen } from "./derive";
import { Film, SealReveal, Stage, STAGE_PRIMARY, STAGE_TEXT } from "./film";
import { useBirthday, useBirthdaySurprises } from "./hooks";

/**
 * Mounted once in the app shell, beside the anniversary's. On either
 * partner's birthday it turns the app's stock to linen; on my own, the first
 * time the day is opened on this device, it plays the opening. On the rare
 * day the anniversary falls on a birthday, the anniversary has the day: its
 * colours win (useOccasionTheme) and only its opening plays.
 */
export function BirthdayOccasion() {
  const birthdays = useBirthday();
  const surprises = useBirthdaySurprises();
  const anniversary = useAnniversary();
  const couple = useCouple();
  const b = birthdays.data;
  const whose = birthdayToday(b);
  useOccasionTheme(whose !== null, "birthday");

  // Which day was closed here, so closing re-renders; openingSeen covers
  // every later visit. Never rendered on the server: the shell shows the
  // splash until the couple has loaded, so localStorage is there to read.
  const [closed, setClosed] = useState<string | null>(null);
  const mine = b?.mine;
  if (whose !== "mine" || !mine || isTheDay(anniversary.data)) return null;
  const key = `${mine.person_id}.${mine.on}`;
  if (closed === key || openingSeen(mine.person_id, mine.on)) return null;
  const forMe = surprises.data?.for_me;
  return (
    <BirthdayOpening
      day={mine}
      from={couple.data?.partner?.display_name.split(" ")[0] ?? null}
      received={forMe?.birthday === mine.on ? forMe : null}
      onClose={() => {
        markOpeningSeen(mine.person_id, mine.on);
        setClosed(key);
      }}
    />
  );
}

/**
 * The opening, in three beats. A wrapped gift by candlelight, and nothing
 * said but that it is theirs. They tap it: the ribbon slides off, the lid
 * lifts and the box throws its petals at the lens, on the swell of the
 * music. Behind the last petal their name arrives, and what is waiting for
 * them. If there is a letter, its seal breaks right here.
 *
 * It waits for the tap because a browser only allows sound after one, and
 * because a present someone opens is better than one that opens itself.
 *
 * `from` is the partner's first name. In the writer's preview `preview`
 * keeps "Open your day" from leaving the preview for the real page.
 */
export function BirthdayOpening({
  day,
  from,
  received,
  onClose,
  preview = false,
}: {
  day: BirthdayDay;
  from: string | null;
  received: SurprisesReceived | null;
  onClose: () => void;
  preview?: boolean;
}) {
  const router = useRouter();
  const score = useRef<HTMLAudioElement>(null);
  const [stage, setStage] = useState<"sealed" | "film" | "words" | "letter">("sealed");
  const [muted, setMuted] = useState(false);
  const letter = day.letter;

  // The music stops with the app in the background, and picks up on return.
  useEffect(() => {
    const el = score.current;
    let resume = false;
    const onHide = () => {
      if (!el) return;
      if (document.hidden) {
        resume = !el.paused;
        el.pause();
      } else if (resume) {
        void el.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  const open = () => {
    // Inside the tap itself, or the phone won't allow the sound. Without
    // sound it is still the film, so a refusal changes nothing.
    void score.current?.play().catch(() => {});
    setStage("film");
  };
  const openDay = () => {
    onClose();
    if (!preview) router.push(routes.birthday());
  };

  const words = stage === "words";
  const gifts = giftLine(from, letter !== null, received);
  return (
    <>
      <audio ref={score} src="/occasion/score.mp3" preload="auto" muted={muted} />
      {stage === "letter" && letter ? (
        <SealReveal
          label={`A letter from ${from ?? "your partner"}`}
          onClose={onClose}
          action={{ label: "Open your day", onClick: openDay }}
        >
          <LetterPaper tone="birthday" letter={letter} from={from ?? ""} to={day.first_name} />
        </SealReveal>
      ) : (
        <Stage labelledBy="birthday-opening-h" onClose={onClose}>
          <Film
            name="gift"
            playing={stage !== "sealed"}
            onCue={() => setStage((s) => (s === "film" ? "words" : s))}
          />
          {/* The linen dims under the words as they come up, so they read over the petals. */}
          <div
            aria-hidden="true"
            className={cx(
              "absolute inset-0 bg-[#14110e] transition-opacity duration-1000 [mask-image:linear-gradient(to_top,#000_40%,transparent_72%)]",
              words ? "opacity-60" : "opacity-0",
            )}
          />

          {stage !== "sealed" ? (
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="press absolute right-3 z-10 min-h-11 px-3 text-[14px] font-semibold text-[#fbf7f0]"
              style={{ top: "calc(var(--safe-top) + 6px)" }}
            >
              {muted ? "Sound on" : "Sound off"}
            </button>
          ) : null}

          {/* Phone: the words on the linen under the table. Wide: to its left. */}
          <div className="relative mx-auto flex w-full max-w-[1080px] grow flex-col justify-end px-7 pb-safe md:px-14 [@media(min-aspect-ratio:5/4)]:justify-center">
            {stage === "sealed" ? (
              <div className="flex max-w-[420px] flex-col pb-5">
                <p className="m-0 animate-occasion-1 text-[12px] font-semibold uppercase tracking-[0.2em]">
                  {weekdayDate(day.on)}
                </p>
                <h1
                  id="birthday-opening-h"
                  className="m-0 mt-3 animate-occasion-2 font-text text-[40px] font-light leading-[1.08] tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[48px]"
                >
                  {day.first_name}, this is for you.
                </h1>
                <p className="m-0 mt-3 animate-occasion-3 font-text text-[19px] italic leading-[1.45] text-[#e6dccf]">
                  {from ? `From ${from}. ` : ""}Best with the sound on.
                </p>
                <div className="mt-7 flex animate-occasion-4 flex-col gap-1">
                  <button type="button" onClick={open} className={STAGE_PRIMARY}>
                    Open it
                  </button>
                  <button type="button" onClick={onClose} className={STAGE_TEXT}>
                    Not now
                  </button>
                </div>
              </div>
            ) : words ? (
              <div className="flex flex-col pb-5">
                <h1 id="birthday-opening-h" className="m-0 font-text font-normal">
                  <span className="block animate-fade text-[30px] font-light italic leading-[1.15] md:text-[36px]">
                    Happy birthday,
                  </span>
                  <BigName name={day.first_name} />
                </h1>
                <div className="max-w-[420px]">
                  <p className="m-0 mt-5 animate-occasion-3 font-text text-[20px] leading-[1.45]">
                    {day.turning ? `${ageWords(day.turning)} today. ` : ""}
                    {gifts ?? "Today is yours."}
                  </p>
                  <div className="mt-7 flex animate-occasion-4 flex-col gap-1">
                    <button
                      type="button"
                      onClick={letter ? () => setStage("letter") : openDay}
                      className={STAGE_PRIMARY}
                    >
                      {letter ? "Open your letter" : "Open your day"}
                    </button>
                    <button type="button" onClick={onClose} className={STAGE_TEXT}>
                      Not now
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <h1 id="birthday-opening-h" className="sr-only">
                Happy birthday, {day.first_name}
              </h1>
            )}
          </div>

          {stage === "film" ? (
            <button
              type="button"
              onClick={() => setStage("words")}
              aria-label="Skip the film"
              className="absolute inset-0"
            />
          ) : null}
        </Stage>
      )}
    </>
  );
}

/** Their name, as large as it will go on one line, a letter at a time. */
function BigName({ name }: { name: string }) {
  const letters = Array.from(name);
  return (
    <>
      <span className="sr-only">{name}</span>
      <span
        aria-hidden="true"
        className="mt-1 block whitespace-nowrap leading-[1.05] tracking-[-0.03em]"
        style={{ fontSize: `min(${Math.round(135 / Math.max(letters.length, 4))}vw, 132px)` }}
      >
        {letters.map((c, i) => (
          <span
            key={i}
            className="inline-block animate-letter whitespace-pre"
            style={{ animationDelay: `${0.25 + i * 0.09}s` }}
          >
            {c}
          </span>
        ))}
      </span>
    </>
  );
}

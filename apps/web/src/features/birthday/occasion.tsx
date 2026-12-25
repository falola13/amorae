"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { isTheDay } from "@/features/anniversary/derive";
import { useAnniversary } from "@/features/anniversary/hooks";
import { useOccasionTheme } from "@/features/anniversary/occasion";
import { LetterPaper } from "@/features/anniversary/sections";
import { useCouple } from "@/features/couple/hooks";
import type { BirthdayDay } from "@/lib/api/types";
import { weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { ageWords, birthdayToday, markOpeningSeen, openingSeen } from "./derive";
import { useBirthday } from "./hooks";

/**
 * Mounted once in the app shell, beside the anniversary's. On either
 * partner's birthday it turns the app's stock to linen; on my own, the first
 * time the day is opened on this device, it plays the opening. On the rare
 * day the anniversary falls on a birthday, the anniversary has the day: its
 * colours win (useOccasionTheme) and only its opening plays.
 */
export function BirthdayOccasion() {
  const birthdays = useBirthday();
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
  return (
    <BirthdayOpening
      day={mine}
      from={couple.data?.partner?.display_name.split(" ")[0] ?? null}
      onClose={() => {
        markOpeningSeen(mine.person_id, mine.on);
        setClosed(key);
      }}
    />
  );
}

/**
 * The opening: the photograph fills the window, and on its linen the words
 * arrive one after another — the date, "Happy birthday", their name. If a
 * letter is waiting, the first button opens it right here: the paper
 * unfolds over the photograph. With reduced motion everything is simply
 * there (the stylesheet stops every animation), and nothing waits on one.
 *
 * `from` is the partner's first name. In the writer's preview `preview`
 * keeps "Open your day" from leaving the preview for the real page.
 */
export function BirthdayOpening({
  day,
  from,
  onClose,
  preview = false,
}: {
  day: BirthdayDay;
  from: string | null;
  onClose: () => void;
  preview?: boolean;
}) {
  const router = useRouter();
  const primary = useRef<HTMLButtonElement>(null);
  const [reading, setReading] = useState(false);
  const letter = day.letter;

  useEffect(() => {
    const timer = setTimeout(() => primary.current?.focus(), 1900);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const openDay = () => {
    onClose();
    if (!preview) router.push(routes.birthday());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="birthday-opening-h"
      className="fixed inset-0 z-50 flex animate-fade flex-col overflow-hidden bg-bg text-ink"
    >
      <div aria-hidden="true" className="occasion-art occasion-art--opening" />

      {reading && letter ? (
        <div className="relative flex grow flex-col overflow-y-auto">
          <div
            className="mx-auto flex w-full max-w-[560px] grow flex-col justify-center px-5 pb-6"
            style={{ paddingTop: "calc(var(--safe-top) + 24px)" }}
          >
            <LetterPaper tone="birthday" letter={letter} from={from ?? ""} to={day.first_name} />
          </div>
          <div className="sticky bottom-0 mx-auto flex w-full max-w-[560px] flex-col gap-1 px-6 pb-safe">
            <button
              type="button"
              onClick={openDay}
              className="press h-[54px] w-full rounded-btn bg-plum text-[16px] font-semibold text-surface"
            >
              Open your day
            </button>
            <button
              type="button"
              onClick={onClose}
              className="press h-11 w-full text-[15px] font-semibold text-plum"
            >
              Close
            </button>
          </div>
        </div>
      ) : (
        // Phone: the words on the linen under the table. Wide: on the linen
        // to the table's left, centred in the window's height.
        <div className="relative mx-auto flex w-full max-w-[1080px] grow flex-col justify-end px-7 pb-safe md:px-14 [@media(min-aspect-ratio:5/4)]:justify-center">
          <div className="flex max-w-[420px] flex-col pb-4">
            <div className="animate-occasion-1 text-[12px] font-semibold uppercase tracking-[0.2em] text-ink">
              {weekdayDate(day.on)}
            </div>
            <h1 id="birthday-opening-h" className="m-0 mt-3 font-text font-normal leading-none">
              <span className="block animate-occasion-2 text-[28px] font-light italic leading-[1.15] text-stone md:text-[32px]">
                Happy birthday,
              </span>
              <span className="mt-1 block animate-occasion-2 text-[60px] leading-[1] tracking-[-0.025em] [overflow-wrap:anywhere] md:text-[72px]">
                {day.first_name}
              </span>
            </h1>
            <p className="m-0 mt-4 animate-occasion-3 font-text text-[19px] italic leading-[1.45] text-ink">
              {day.turning ? `${ageWords(day.turning)} today.` : "Today is yours."}
              {letter && from ? ` ${from} left you a letter.` : ""}
            </p>
          </div>
          <div className="flex max-w-[420px] animate-occasion-4 flex-col gap-1 pb-4">
            <button
              ref={primary}
              type="button"
              onClick={letter ? () => setReading(true) : openDay}
              className="press h-[54px] w-full rounded-btn bg-plum text-[16px] font-semibold text-surface"
            >
              {letter ? "Open your letter" : "Open your day"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="press h-11 w-full text-[15px] font-semibold text-plum"
            >
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { cx } from "@/components/ui/kit";
import type { BirthdayDay, SurpriseItem, SurprisesReceived } from "@/lib/api/types";
import { dayName, weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { OnTop } from "@/features/anniversary/celebrate";
import { CandleEnd } from "./candle";
import { ageWords, clockLabel, dayTimeline, evening, nextMoment } from "./derive";
import { Countdown, SurpriseReveal, WaxSeal } from "./surprises";

/*
 * The top of the birthday person's screens. In the days before, the gift is
 * on the table and still wrapped, under the number of days to go. On the day
 * it is the table as the opening left it: the box open, petals everywhere,
 * candlelight in either theme, and the next surprise within reach.
 */

/** Their name, as large as it will go on one line, a letter at a time. */
export function BigName({ name, still = false }: { name: string; still?: boolean }) {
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
            className={cx("inline-block whitespace-pre", !still && "animate-letter")}
            style={still ? undefined : { animationDelay: `${0.25 + i * 0.09}s` }}
          >
            {c}
          </span>
        ))}
      </span>
    </>
  );
}

/**
 * The day itself. `top` runs it up under the status bar, for Home, where
 * `actions` (the two icons) sit on the photograph.
 */
export function TodayHero({
  day,
  from,
  received,
  timezone,
  onOpen,
  onWish,
  wishFailed = false,
  onReplay,
  top = false,
  actions,
}: {
  day: BirthdayDay;
  from: string | null;
  received: SurprisesReceived | null;
  timezone: string;
  onOpen: (id: string) => void;
  onWish: (text: string) => void;
  wishFailed?: boolean;
  /** Plays the opening again. */
  onReplay?: () => void;
  top?: boolean;
  actions?: ReactNode;
}) {
  return (
    <section
      className={cx(
        "relative -mx-6 flex min-h-[min(82svh,720px)] shrink-0 flex-col justify-between overflow-hidden bg-[#1f1c18] text-[#fbf7f0] md:mx-0 md:min-h-[640px] md:rounded-[26px]",
        top && "-mt-[calc(8px+var(--safe-top))] md:mt-2",
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the film's last frame, already sized */}
      <img
        src="/occasion/gift-last.webp"
        alt=""
        className="absolute inset-0 h-full w-full animate-settle object-cover object-top"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[#14110e] opacity-70 [mask-image:linear-gradient(to_top,#000_38%,transparent_74%)]"
      />
      <div
        className="relative px-6 md:px-8"
        style={top ? { paddingTop: "calc(var(--safe-top) + 14px)" } : undefined}
      >
        {actions}
      </div>
      <div className="relative px-6 pb-7 md:px-8 md:pb-9">
        <p className="m-0 text-[12px] font-semibold uppercase tracking-[0.2em]">
          {weekdayDate(day.on)}
        </p>
        <h1 className="m-0 mt-3 font-text font-normal">
          <span className="block text-[28px] font-light italic leading-[1.15]">
            Happy birthday,
          </span>
          <BigName name={day.first_name} still />
        </h1>
        <p className="m-0 mt-3 font-text text-[19px] italic leading-[1.45] text-[#e6dccf]">
          {day.turning
            ? `${ageWords(day.turning)} today.`
            : from
              ? `${from} has been waiting for today.`
              : "Today is yours."}
        </p>
        {from ? (
          <NextSurprise
            name={day.first_name}
            received={received}
            from={from}
            timezone={timezone}
            onOpen={onOpen}
            onWish={onWish}
            wishFailed={wishFailed}
          />
        ) : null}
        {onReplay ? (
          <button
            type="button"
            onClick={onReplay}
            className="press -mb-3 mt-2 min-h-11 text-[15px] font-semibold text-[#fbf7f0]"
          >
            Play the opening again
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** The one thing to do in a birthday hero, under the words. */
export const PANEL =
  "mt-6 flex w-full max-w-[420px] items-center gap-4 rounded-[20px] px-4 py-3.5 text-left no-underline";

/**
 * The reason to come back through the day: a surprise to break open right
 * here, or the next one's seal with its time running down. When they have all
 * been read, the candle that ends it.
 */
function NextSurprise({
  name,
  received,
  from,
  timezone,
  onOpen,
  onWish,
  wishFailed,
}: {
  name: string;
  received: SurprisesReceived | null;
  from: string;
  timezone: string;
  onOpen: (id: string) => void;
  onWish: (text: string) => void;
  wishFailed: boolean;
}) {
  // Lit, or already out and gone back to for the page.
  const [candle, setCandle] = useState<"lit" | "after" | null>(null);
  // Evening comes while the screen is open, with nothing else to redraw it.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const end = evening(received, timezone, new Date());
  const [revealing, setRevealing] = useState<SurpriseItem | null>(null);
  const ready = dayTimeline(received).flatMap((e) =>
    e.open && !e.item.opened_at ? [e.item] : [],
  )[0];
  const next = nextMoment(received, new Date());
  return (
    <>
      {ready ? (
        <button
          type="button"
          onClick={() => {
            setRevealing(ready);
            onOpen(ready.id);
          }}
          className={cx(PANEL, "press bg-[#fbf7f0] text-[#2a1d22]")}
        >
          <WaxSeal size={56} />
          <span className="flex grow flex-col">
            <span className="font-text text-[20px] leading-[1.3]">Something from {from}</span>
            <span className="text-[15px] font-semibold text-[#7b2c4f]">Tap to break the seal</span>
          </span>
        </button>
      ) : next ? (
        <Link
          href={`${routes.birthday()}#your-day`}
          className={cx(PANEL, "press bg-[#2a241e] text-[#fbf7f0]")}
        >
          <WaxSeal size={56} />
          <span className="flex grow flex-col">
            <span className="font-text text-[20px] leading-[1.3]">
              <Countdown opensAt={next.opens_at} />
            </span>
            <span className="lining text-[15px] text-[#e6dccf]">
              Your next surprise, at {clockLabel(next.opens_at, timezone)}
            </span>
          </span>
        </Link>
      ) : end === "candle" ? (
        <button
          type="button"
          onClick={() => setCandle("lit")}
          className={cx(PANEL, "press bg-[#fbf7f0] text-[#2a1d22]")}
        >
          <CandleThumb />
          <span className="flex grow flex-col">
            <span className="font-text text-[20px] leading-[1.3]">One last thing</span>
            <span className="text-[15px] font-semibold text-[#7b2c4f]">Make a wish</span>
          </span>
        </button>
      ) : end === "wished" && !received?.wish?.text ? (
        <button
          type="button"
          onClick={() => setCandle("after")}
          className={cx(PANEL, "press bg-[#2a241e] text-[#fbf7f0]")}
        >
          <CandleThumb out />
          <span className="flex grow flex-col">
            <span className="font-text text-[20px] leading-[1.3]">Your wish is made</span>
            <span className="text-[15px] font-semibold text-[#e9cdd9]">
              Write it down, only for you
            </span>
          </span>
        </button>
      ) : end === "later" || end === "wished" ? (
        <div className={cx(PANEL, "bg-[#2a241e] text-[#fbf7f0]")}>
          <CandleThumb out={end === "wished"} />
          <span className="flex grow flex-col">
            <span className="font-text text-[20px] leading-[1.3]">
              {end === "later" ? "Come back tonight" : "Your wish is sealed"}
            </span>
            <span className="text-[15px] text-[#e6dccf]">
              {end === "later" ? "There is one last thing." : `Goodnight, ${name}.`}
            </span>
          </span>
        </div>
      ) : null}
      {candle ? (
        <OnTop>
          <CandleEnd
            name={name}
            onWish={onWish}
            failed={wishFailed}
            after={candle === "after"}
            onClose={() => setCandle(null)}
          />
        </OnTop>
      ) : null}
      {revealing ? (
        <SurpriseReveal
          item={revealing}
          from={from}
          timezone={timezone}
          onClose={() => setRevealing(null)}
        />
      ) : null}
    </>
  );
}

/** The candle, the size of a wax seal: lit, or out. */
function CandleThumb({ out = false }: { out?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed local photograph, already sized
    <img
      src={out ? "/occasion/candle-thumb-out.webp" : "/occasion/candle-thumb.webp"}
      alt=""
      width={56}
      height={56}
      className="shrink-0 rounded-full"
    />
  );
}

/**
 * The week before, over the wrapped gift (BirthdayArt, beside <Main>): how
 * many days are left, and a gift that will not be opened early. It promises
 * only the gift, which opens for everyone; whether anything was written is
 * never hinted at. `onPeek` lets the photograph give a little when tried.
 */
export function WeekHero({
  day,
  days,
  greeting,
  onPeek,
}: {
  day: BirthdayDay;
  days: number;
  greeting: string;
  onPeek: () => void;
}) {
  const [peeked, setPeeked] = useState(false);
  // The answer is a passing one: the gift can always be tried again.
  useEffect(() => {
    if (!peeked) return;
    const t = setTimeout(() => setPeeked(false), 4000);
    return () => clearTimeout(t);
  }, [peeked]);
  return (
    <section className="pt-[min(40vw,200px)] md:min-h-[300px] md:max-w-[360px] md:pt-6 lg:max-w-[400px]">
      <p className="m-0 text-[12px] font-semibold uppercase tracking-[0.2em] text-ink">
        {greeting}
      </p>
      <h1 className="m-0 mt-2 font-text font-normal text-ink">
        {days === 1 ? (
          <span className="block text-[min(20vw,92px)] leading-[1.05] tracking-[-0.03em]">
            Tomorrow
          </span>
        ) : (
          <span className="lining block text-[148px] font-light leading-[0.88] tracking-[-0.05em]">
            {days}
          </span>
        )}
        <span className="mt-2 block text-[28px] font-light italic leading-[1.2] text-stone">
          {days === 1 ? "is your birthday" : "days to your birthday"}
        </span>
      </h1>
      <div className="mt-3 flex min-h-11 items-center" aria-live="polite">
        {peeked ? (
          <p className="m-0 animate-fade font-text text-[18px] italic text-plum">
            Not yet. It opens {days === 1 ? "tomorrow" : `on ${dayName(day.on)}`}.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => {
              setPeeked(true);
              onPeek();
            }}
            className="press min-h-11 text-[16px] font-semibold text-plum"
          >
            Open the gift
          </button>
        )}
      </div>
    </section>
  );
}

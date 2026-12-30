"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { cx, Para } from "@/components/ui/kit";
import { OnTop } from "@/features/anniversary/celebrate";
import type { BirthdayDay, BirthdayPhoto, Couple, KeptBirthday } from "@/lib/api/types";
import { longDate, longDateYear } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { ageWords, justHad, keptDay, keptReceived } from "./derive";
import { PANEL } from "./hero";
import { useKeptBirthdays, useOpenSurprise } from "./hooks";
import { BirthdayOpening } from "./occasion";
import { BirthdaySection, LetterFrom, SectionHeading } from "./sections";
import { NotesSoFar, ReasonsDeck, WaxSeal, YourDay } from "./surprises";

/*
 * Birthdays gone by. The day itself is one day, but what was made for it is
 * kept whole: the gift to open again, the photographs, the letter and every
 * surprise. The one it was for finds theirs here, and the one who planned it
 * finds what they gave.
 */

const TILTS = [-2.6, 1.8, -1.2, 2.4, -1.9, 1.3];
const WAITING = "bg-[#e4dacb]";

/**
 * The opening's photographs, to look at for as long as you like: prints in a
 * row, each lying a little crooked and straightening as it comes to the
 * middle (globals.css, .print-row, where the browser can).
 */
export function TheTwoOfYou({ photos }: { photos: BirthdayPhoto[] }) {
  if (photos.length === 0) return null;
  return (
    <BirthdaySection id="photos">
      <SectionHeading
        kicker="From the opening"
        sub={photos.length > 1 ? `${photos.length} photos, to look at slowly.` : undefined}
      >
        The two of you
      </SectionHeading>
      <ul
        aria-label="Photos from the opening"
        tabIndex={0}
        className="print-row -mx-6 m-0 flex list-none snap-x snap-mandatory items-center gap-5 overflow-x-auto overscroll-x-contain px-[14vw] pb-9 pt-3 outline-none [scrollbar-width:none] md:-mx-8 md:px-16 md:[mask-image:linear-gradient(to_right,transparent,#000_7%,#000_93%,transparent)] [&::-webkit-scrollbar]:hidden"
      >
        {photos.map((p, i) => (
          <li key={p.id} className="shrink-0 snap-center">
            <div
              className="print relative bg-[#fbf7f0] p-2.5 pb-9 shadow-[0_22px_40px_-22px_rgba(40,25,15,0.6)]"
              style={{ "--tilt": `${TILTS[i % TILTS.length]}deg` } as React.CSSProperties}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
              <img
                src={p.url}
                alt={`Photo ${i + 1} of ${photos.length}`}
                loading="lazy"
                draggable={false}
                className={cx(
                  "block h-auto max-h-[min(52vh,440px)] min-h-[150px] w-auto min-w-[130px] max-w-[68vw] object-cover md:max-w-[420px]",
                  WAITING,
                )}
              />
              {p.caption ? (
                <p className="absolute inset-x-2.5 bottom-0 m-0 flex h-9 items-center justify-center">
                  <span className="line-clamp-2 text-center font-text text-[13px] italic leading-4 text-[#3d322b]">
                    {p.caption}
                  </span>
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </BirthdaySection>
  );
}

/** Up to three of the day's photographs, dealt onto the corner of a card. */
function Fan({ photos }: { photos: BirthdayPhoto[] }) {
  const three = photos.slice(0, 3);
  return (
    <span aria-hidden="true" className="relative mr-1 block h-[104px] w-[104px] shrink-0">
      {three.map((p, i) => (
        <span
          key={p.id}
          className="absolute inset-0 m-auto block h-[92px] w-[76px] bg-[#fbf7f0] p-1 pb-3.5 shadow-[0_10px_22px_-10px_rgba(0,0,0,0.9)]"
          style={{
            transform: `translateX(${(i - (three.length - 1) / 2) * 15}px) rotate(${(i - (three.length - 1) / 2) * 9 - 2}deg)`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
          <img
            src={p.url}
            alt=""
            loading="lazy"
            className={cx("h-full w-full object-cover", WAITING)}
          />
        </span>
      ))}
    </span>
  );
}

/** A birthday gone by, as a card to open: the candlelit table, and a few of its photographs. */
export function KeptCard({
  href,
  kicker,
  title,
  action,
  photos,
}: {
  href: string;
  kicker: string;
  title: string;
  action: string;
  photos: BirthdayPhoto[];
}) {
  return (
    <Link
      href={href}
      className="press relative flex min-h-[148px] items-center justify-between gap-3 overflow-hidden rounded-[22px] bg-[#1f1c18] px-5 py-5 text-[#fbf7f0] no-underline shadow-[0_22px_44px_-26px_rgba(40,25,15,0.7)]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the film's last frame, already sized */}
      <img
        src="/occasion/gift-last.webp"
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-[center_42%] opacity-45"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[#14110e] opacity-80 [mask-image:linear-gradient(to_right,#000_30%,transparent_95%)]"
      />
      <span className="relative flex min-w-0 flex-col">
        <span className="lining text-[12px] font-semibold uppercase tracking-[0.18em] text-[#e6dccf]">
          {kicker}
        </span>
        <span className="mt-2 font-text text-[26px] leading-[1.15] tracking-[-0.01em] [overflow-wrap:anywhere]">
          {title}
        </span>
        <span className="mt-2 text-[15px] font-semibold text-[#e9cdd9]">{action}</span>
      </span>
      {photos.length > 0 ? <Fan photos={photos} /> : null}
    </Link>
  );
}

/** Every birthday gone by, newest first: mine to open again, or theirs as I gave it. */
export function KeptBirthdayList({ kept, of }: { kept: KeptBirthday[]; of?: string }) {
  if (kept.length === 0) return null;
  return (
    <BirthdaySection id="kept">
      <SectionHeading
        kicker="Kept"
        sub={
          of
            ? "Everything you made for the day."
            : "The gift, the photos, the letter and every surprise."
        }
      >
        {of ? `What you gave ${of}` : "Open it all again"}
      </SectionHeading>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {kept.map((k) => (
          <li key={k.birthday}>
            <KeptCard
              href={routes.birthdayKept({ on: k.birthday, given: Boolean(of) })}
              kicker={longDateYear(k.birthday)}
              title={
                k.turning
                  ? `${of ? `${of} at` : "You at"} ${ageWords(k.turning).toLowerCase()}`
                  : of
                    ? `${of}’s birthday`
                    : "Your birthday"
              }
              action={of ? "Look back" : "Open it again"}
              photos={k.photos}
            />
          </li>
        ))}
      </ul>
    </BirthdaySection>
  );
}

/**
 * Home, in the week after my birthday: the way back in, while it is still
 * fresh. After that it lives on the birthday page.
 */
export function JustHadHomeCard({ day }: { day: BirthdayDay | null | undefined }) {
  const soon = justHad(day);
  const last = useKeptBirthdays(soon).data?.mine[0];
  // The latest one kept might be an older year's, if nobody planned this one.
  if (!soon || !day || !last || Number(day.on.slice(0, 4)) - Number(last.birthday.slice(0, 4)) > 1)
    return null;
  return (
    <div className="mt-6">
      <KeptCard
        href={routes.birthdayKept({ on: last.birthday })}
        kicker="Your birthday"
        title="It’s all still here"
        action="Open it again"
        photos={last.photos}
      />
    </div>
  );
}

/** One birthday gone by, whole: the opening to play again, then everything it held. */
export function KeptBirthdayView({
  kept,
  given,
  couple,
}: {
  kept: KeptBirthday;
  /** My partner's, as I gave it, rather than my own. */
  given: boolean;
  couple: Couple;
}) {
  const [playing, setPlaying] = useState(false);
  const { mutate: openSurprise } = useOpenSurprise();
  const onOpen = useCallback(
    (id: string) => {
      if (!given) openSurprise(id);
    },
    [given, openSurprise],
  );

  const first = (name: string | undefined) => name?.split(" ")[0] ?? "";
  const me = { id: couple.me.id, first: first(couple.me.display_name) };
  const them = { id: couple.partner?.id ?? "", first: first(couple.partner?.display_name) };
  const [person, from] = given ? [them, me.first] : [me, them.first || "your partner"];
  const day = keptDay(kept, person);
  const received = keptReceived(kept, given);

  return (
    <>
      <section className="relative -mx-6 flex min-h-[min(74svh,640px)] flex-col justify-end overflow-hidden bg-[#1f1c18] text-[#fbf7f0] md:mx-0 md:min-h-[560px] md:rounded-[26px]">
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
        <div className="relative px-6 pb-7 md:px-8 md:pb-9">
          <p className="lining m-0 text-[12px] font-semibold uppercase tracking-[0.2em]">
            {longDateYear(kept.birthday)}
          </p>
          <h1 className="m-0 mt-3 font-text text-[46px] font-normal leading-[1.04] tracking-[-0.02em] [overflow-wrap:anywhere]">
            <span className="block text-[28px] font-light italic leading-[1.15] tracking-normal">
              {given ? `${person.first}’s birthday` : "Your birthday"}
            </span>
            {kept.turning ? ageWords(kept.turning) : "Kept"}
          </h1>
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className={cx(PANEL, "press bg-[#fbf7f0] text-[#2a1d22]")}
          >
            <WaxSeal size={56} />
            <span className="flex grow flex-col">
              <span className="font-text text-[20px] leading-[1.3]">Open the gift again</span>
              <span className="text-[15px] font-semibold text-[#7b2c4f]">
                {given ? `The way ${person.first} did` : "Just as it was"}
              </span>
            </span>
          </button>
        </div>
      </section>

      {kept.letter ? (
        <BirthdaySection id="letter">
          <SectionHeading kicker={given ? "Your letter" : "For you"}>
            {given ? "What you wrote" : `A letter from ${from}`}
          </SectionHeading>
          <LetterFrom letter={kept.letter} from={from} to={person.first} />
        </BirthdaySection>
      ) : null}

      <TheTwoOfYou photos={kept.photos} />
      <YourDay received={received} from={from} timezone={couple.timezone} onOpen={onOpen} past />
      <ReasonsDeck received={received} from={from} onOpen={onOpen} />
      <NotesSoFar received={received} from={from} timezone={couple.timezone} onOpen={onOpen} past />

      {kept.wished ? (
        <BirthdaySection id="wish">
          <div className="flex items-center gap-4">
            <WaxSeal size={56} />
            <div className="flex flex-col">
              <h2 className="m-0 font-text text-[22px] font-normal text-ink">Your wish</h2>
              <Para size="support">
                Sealed until {longDate(kept.birthday)} comes round again. Only you will read it.
              </Para>
            </div>
          </div>
        </BirthdaySection>
      ) : null}

      {playing ? (
        <OnTop>
          <BirthdayOpening
            day={day}
            from={from}
            received={received}
            stay
            onClose={() => setPlaying(false)}
          />
        </OnTop>
      ) : null}
    </>
  );
}

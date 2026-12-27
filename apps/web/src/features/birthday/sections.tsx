"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import { count, photosOfTheYear, yearTiles } from "@/features/anniversary/derive";
import { LetterPaper, PastLetters } from "@/features/anniversary/sections";
import { lookupScripture, type Scripture } from "@/features/prayers/scripture";
import type { AnniversaryYear, BirthdayDay, BirthdayLetter, Memory } from "@/lib/api/types";
import { shortMonth, weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { parseReference } from "@/lib/scripture/parse";
import { blessingFor } from "./blessings";
import { letterCard, writableFromLabel } from "./derive";
import { SealRevealOnTop, SealedLetter } from "./film";

/*
 * The birthday's pages are set like a printed card rather than a party: the
 * photograph at the top, then type on linen. Sections are separated by a
 * hairline and introduced by a small capital and a Fraunces title, left
 * aligned. Colour is the plum of the ribbon, used only where something can
 * be done, and the ink and stone of the page. Nothing glows, nothing is
 * drawn: the photograph is the one picture.
 */

const KICKER = "text-[12px] font-semibold uppercase tracking-[0.2em] text-stone";

/** A section's title: a small capital, then the words in the text serif. */
export function SectionHeading({
  kicker,
  children,
  sub,
}: {
  kicker?: string;
  children: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div className="mb-6">
      {kicker ? <p className={cx("m-0", KICKER)}>{kicker}</p> : null}
      <h2 className="m-0 mt-2 font-text text-title font-normal text-ink">{children}</h2>
      {sub ? <p className="m-0 mt-1.5 text-support text-stone">{sub}</p> : null}
    </div>
  );
}

/** A section, ruled off from the one before. */
export function BirthdaySection({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cx("mt-12 scroll-mt-6 border-t border-line pt-10", className)}>
      {children}
    </section>
  );
}

/**
 * The headline over the photograph. On a phone the photograph's table takes
 * the top of the screen, so the words begin below it, on the linen; from a
 * tablet up the wide frame leaves the left half empty and the words sit
 * there instead. `children` is the line of actions under it.
 */
export function BirthdayHero({
  kicker,
  lead,
  name,
  sub,
  children,
}: {
  kicker: string;
  lead: string;
  name: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="pt-[min(46vw,236px)] md:min-h-[300px] md:max-w-[360px] md:pt-12 lg:max-w-[400px]">
      {/* Ink, not stone: it can sit on the last of the photograph's linen. */}
      <p className="m-0 text-[12px] font-semibold uppercase tracking-[0.2em] text-ink">{kicker}</p>
      <h1 className="m-0 mt-3 font-text font-normal leading-none text-ink">
        <span className="block text-[26px] font-light italic leading-[1.15] text-stone md:text-[30px]">
          {lead}
        </span>
        <span className="mt-1 block text-[54px] leading-[1] tracking-[-0.025em] [overflow-wrap:anywhere] md:text-[64px]">
          {name}
        </span>
      </h1>
      {sub ? (
        <p className="m-0 mt-4 font-text text-[19px] italic leading-[1.45] text-stone">{sub}</p>
      ) : null}
      {children}
    </section>
  );
}

/** The letter to the birthday person: sealed until tapped, then the seal breaks. */
export function LetterFrom({
  letter,
  from,
  to,
}: {
  letter: BirthdayLetter;
  from: string;
  to: string;
}) {
  const [open, setOpen] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const paper = <LetterPaper tone="birthday" letter={letter} from={from} to={to} />;
  const close = () => setRevealing(false);
  return (
    <>
      {open ? (
        paper
      ) : (
        <SealedLetter
          title={`To ${to}`}
          note="Tap to break the seal"
          onOpen={() => {
            setOpen(true);
            setRevealing(true);
          }}
        />
      )}
      {revealing ? (
        <SealRevealOnTop
          label={`A letter from ${from}`}
          onClose={close}
          action={{ label: "Keep it", onClick: close }}
        >
          {paper}
        </SealRevealOnTop>
      ) : null}
    </>
  );
}

/**
 * The year since the last birthday: what was kept and prayed and finished,
 * set as figures, then the year's photographs. Nothing at zero, and nothing
 * at all for a quiet year — a birthday should not carry a reproach.
 */
export function YourYear({
  year,
  memories,
  title = "Your year",
}: {
  year: AnniversaryYear;
  memories: Memory[];
  title?: string;
}) {
  const tiles = yearTiles(year).slice(0, 6);
  const photos = photosOfTheYear(memories, year, 7);
  if (tiles.length === 0 && photos.length === 0) return null;
  const [lead, ...rest] = photos;
  return (
    <BirthdaySection>
      <SectionHeading
        kicker={`${shortMonth(year.from)} ${year.from.slice(0, 4)} to today`}
        sub="Since your last birthday"
      >
        {title}
      </SectionHeading>

      {tiles.length > 0 ? (
        <dl className="m-0 grid grid-cols-2 gap-x-6 md:grid-cols-3">
          {tiles.map((t) => (
            <div key={t.label} className="flex flex-col border-t border-line py-4">
              <dd className="lining m-0 font-text text-[44px] font-light leading-none tracking-[-0.02em] text-ink">
                {count(t.n)}
              </dd>
              <dt className="mt-2 text-support text-stone">{t.label}</dt>
            </div>
          ))}
        </dl>
      ) : null}

      {lead ? (
        <div className={cx("grid grid-cols-2 gap-3 md:grid-cols-3", tiles.length > 0 && "mt-8")}>
          <Photo memory={lead} className="col-span-2 md:col-span-3" wide />
          {rest.map((m) => (
            <Photo key={m.id} memory={m} />
          ))}
        </div>
      ) : null}
    </BirthdaySection>
  );
}

function Photo({
  memory,
  className,
  wide = false,
}: {
  memory: Memory;
  className?: string;
  wide?: boolean;
}) {
  return (
    <Link href={routes.memories} className={cx("press block text-ink no-underline", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
      <img
        src={memory.photo_url}
        alt={memory.title}
        loading="lazy"
        className={cx(
          "w-full rounded-[18px] bg-photo object-cover",
          wide ? "aspect-[4/3] md:aspect-[16/9]" : "aspect-square",
        )}
      />
      <span className="mt-2 flex items-baseline justify-between gap-2">
        <span className="truncate font-text text-[16px] italic">{memory.title}</span>
        <span className="shrink-0 text-[12px] text-stone">
          {shortMonth(memory.date)} {memory.date.slice(0, 4)}
        </span>
      </span>
    </Link>
  );
}

/**
 * A blessing for the year ahead: a short prayer in their name, and the verse
 * it rests on. The verse's words are looked up and appear only if that
 * works; the prayer stands on its own if it doesn't.
 */
export function Blessing({
  on,
  name,
  title,
  sub,
}: {
  on: string;
  name: string;
  title: string;
  sub: string;
}) {
  const blessing = blessingFor(on);
  const [verse, setVerse] = useState<Scripture | null>(null);

  useEffect(() => {
    let live = true;
    const ref = parseReference(blessing.lookup)?.canonical ?? blessing.lookup;
    void lookupScripture(ref).then((r) => {
      if (live && r.ok) setVerse(r.scripture);
    });
    return () => {
      live = false;
    };
  }, [blessing.lookup]);

  return (
    <BirthdaySection id="blessing">
      <SectionHeading kicker="A blessing" sub={sub}>
        {title}
      </SectionHeading>
      <div className="flex flex-col gap-3">
        {blessing.prayer(name).map((line) => (
          <p key={line} className="m-0 font-text text-reading text-ink">
            {line}
          </p>
        ))}
        <p className="m-0 mt-1 font-text text-reading italic text-stone">Amen.</p>
      </div>
      {verse ? (
        <figure className="m-0 mt-8 border-l-2 border-plum/40 pl-5">
          <blockquote
            data-selectable
            className="m-0 font-text text-bodylg italic leading-[1.55] text-ink"
          >
            {verse.text}
          </blockquote>
          <figcaption className="mt-2 text-support text-stone">
            {blessing.reference} · {verse.translation}
          </figcaption>
        </figure>
      ) : null}
    </BirthdaySection>
  );
}

/** Letters from birthdays gone by, under the birthday's own heading. */
export function PastBirthdayLetters({
  letters,
  nameOf,
  title,
}: {
  letters: BirthdayLetter[];
  nameOf: (id: string) => string;
  title: string;
}) {
  return (
    <PastLetters
      letters={letters}
      nameOf={nameOf}
      className="mt-12 border-t border-line pt-10"
      heading={<SectionHeading kicker="Kept">{title}</SectionHeading>}
    />
  );
}

/**
 * The writer's letter, before the day: a card to write it, change it, or see
 * when writing opens. Only ever given the partner's day — never mine — so the
 * birthday person cannot be shown a hint of what is waiting for them.
 */
export function LetterAhead({ partner, className }: { partner: BirthdayDay; className?: string }) {
  const card = letterCard(partner);
  if (!card) {
    if (partner.days_until <= 0) return null;
    // Outside the window: say when it opens, plainly, and nothing more.
    return (
      <p className={cx("m-0 text-support text-stone", className)}>
        You can write {partner.first_name} a letter from {writableFromLabel(partner)}. It stays
        sealed until the morning of their birthday.
      </p>
    );
  }
  return (
    <Link
      href={routes.birthdayLetter}
      className={cx(
        "press pebble flex items-center gap-4 px-5 py-4 text-ink no-underline",
        className,
      )}
    >
      <Icon name={partner.letter ? "letter" : "pencil"} size={22} className="shrink-0 text-plum" />
      <span className="flex grow flex-col">
        <span className="text-[16px] font-semibold">{card.title}</span>
        <span className="text-support text-stone">{card.sub}</span>
      </span>
      <Icon name="right" size={18} className="text-stone" />
    </Link>
  );
}

/** The banner on the writer's preview, so it is never mistaken for the day. */
export function PreviewNote({ day }: { day: BirthdayDay }) {
  return (
    <div className="mt-2 flex items-start gap-3 rounded-[18px] border border-dashed border-edge bg-bg px-4 py-3">
      <Icon name="moon" size={20} className="mt-0.5 shrink-0 text-stone" />
      <div className="flex grow flex-col">
        <span className="text-[15px] font-semibold">A preview of {weekdayDate(day.on)}</span>
        <span className="text-support text-stone">
          Only you can see this, and nothing is sent. Open everything the way {day.first_name} will.
          On the day itself, each surprise stays sealed until its time.
        </span>
      </div>
    </div>
  );
}

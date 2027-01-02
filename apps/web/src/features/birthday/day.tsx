"use client";

import Link from "next/link";
import { useCallback, useState, type ReactNode } from "react";

import { Icon } from "@/components/icons";
import { Button, LinkButton, Para } from "@/components/ui/kit";
import { whenLabel } from "@/features/anniversary/derive";
import { OnTop } from "@/features/anniversary/celebrate";
import { LetterPaper } from "@/features/anniversary/sections";
import { MemoryComposer } from "@/features/together/components/memory-composer";
import { useMemories } from "@/features/together/hooks";
import type { BirthdayDay, Couple } from "@/lib/api/types";
import { longDate, weekdayDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { CheerButton } from "./cheer";
import { ageWords, isSealed, justHad, localParts, previewReceived } from "./derive";
import { CandleEnd } from "./candle";
import { useBirthdaySurprises, useKeptBirthdays, useMakeWish, useOpenSurprise } from "./hooks";
import { KeptBirthdayList, TheTwoOfYou } from "./kept";
import { TodayHero, WeekHero } from "./hero";
import { BirthdayOpening } from "./occasion";
import { BirthdayAhead } from "./ahead";
import { PlanOnTheDay } from "./plan";
import {
  BirthdayHero,
  BirthdaySection,
  Blessing,
  LetterFrom,
  PastBirthdayLetters,
  PreviewNote,
  SectionHeading,
  YourYear,
  WritingOpens,
} from "./sections";
import { NoteCard, NotesSoFar, ReasonsDeck, YourDay } from "./surprises";

const firstOf = (name: string) => name.split(" ")[0];

/** Today on the couple's calendar, the one every surprise is timed by. */
const coupleToday = (couple: Couple) => localParts(new Date().toISOString(), couple.timezone).date;

/** Who wrote a letter, by first name: one of the two of them. */
function namer(couple: Couple) {
  const me = firstOf(couple.me.display_name);
  const partner = couple.partner ? firstOf(couple.partner.display_name) : "";
  return (id: string) => (id === couple.me.id ? me : partner);
}

/**
 * My own birthday: the greeting over the photograph, my partner's letter in
 * its envelope, the year I had, a blessing, and letters from other years.
 * Shared by Home on the day and the birthday page. In the writer's preview
 * (`preview`), `day` is the partner's, shaped by previewOf, and `couple` is
 * read from the birthday person's side so names land the right way round.
 *
 * The birthday week's surprises follow the letter on the birthday page: the
 * day's moments, the reasons, and the morning notes folded at the bottom.
 * On Home (`onHome`) only the next one shows, in the hero, so Home stays the
 * place to come back to rather than the whole day at once.
 *
 * The writer's preview starts with the opening, as the day will, and holds
 * everything they have planned, already past its time so it can be opened.
 * What is opened there is kept on the screen and never sent.
 */
export function MineDay({
  day,
  couple,
  preview = false,
  onHome = false,
  actions,
  first,
}: {
  day: BirthdayDay;
  couple: Couple;
  preview?: boolean;
  onHome?: boolean;
  /** Home's two icons, which sit on the photograph. */
  actions?: ReactNode;
  /** What comes straight after the greeting, before the letter. */
  first?: ReactNode;
}) {
  const memories = useMemories();
  const surprises = useBirthdaySurprises();
  const { mutate: openSurprise } = useOpenSurprise();
  const [tried, setTried] = useState<ReadonlySet<string>>(new Set());
  const forMe = surprises.data?.for_me;
  const plan = surprises.data?.for_partner;
  const received = preview
    ? plan?.birthday === day.on
      ? previewReceived(plan, tried)
      : null
    : forMe?.birthday === day.on
      ? forMe
      : null;
  const onOpen = useCallback(
    (id: string) => {
      if (preview) setTried((s) => new Set(s).add(id));
      else openSurprise(id);
    },
    [preview, openSurprise],
  );
  const wish = useMakeWish();
  const [ending, setEnding] = useState(false);
  const [replay, setReplay] = useState(preview);
  const [keeping, setKeeping] = useState(false);
  const nameOf = namer(couple);
  // Whoever is not the birthday person: in a preview, that is me.
  const from = preview
    ? firstOf(couple.me.display_name)
    : couple.partner
      ? firstOf(couple.partner.display_name)
      : null;

  return (
    <>
      <TodayHero
        day={day}
        from={from}
        received={received}
        timezone={couple.timezone}
        onOpen={onOpen}
        // A wish tried in the preview goes nowhere, like everything else there.
        onWish={(text) => {
          if (!preview) wish.mutate(text);
        }}
        wishFailed={wish.isError}
        onReplay={() => setReplay(true)}
        top={onHome}
        actions={actions}
      />
      {preview ? <PreviewNote day={day} /> : null}
      {first}

      {day.letter && from ? (
        <BirthdaySection id="letter">
          <SectionHeading kicker="For you" sub="Sealed until today. It opened at midnight.">
            A letter from {from}
          </SectionHeading>
          <LetterFrom letter={day.letter} from={from} to={day.first_name} />
        </BirthdaySection>
      ) : preview ? (
        <BirthdaySection id="letter">
          <SectionHeading kicker="For them">Your letter goes here</SectionHeading>
          <Para>
            You haven&rsquo;t written {day.first_name} a letter yet. Whatever you write stays sealed
            until the morning of their birthday.
          </Para>
          <LinkButton href={routes.birthdayLetter} variant="secondary" className="mt-4">
            Write it now
          </LinkButton>
        </BirthdaySection>
      ) : null}

      {onHome && received ? (
        <LinkButton href={routes.birthday()} variant="secondary" className="mt-6">
          See everything {from} planned
        </LinkButton>
      ) : null}

      {!onHome && from ? (
        <>
          <TheTwoOfYou photos={received?.photos ?? []} />
          <YourDay received={received} from={from} timezone={couple.timezone} onOpen={onOpen} />
          <ReasonsDeck received={received} from={from} onOpen={onOpen} />
        </>
      ) : null}

      {day.year ? (
        <YourYear year={day.year} memories={memories.data ?? []} />
      ) : preview ? (
        <BirthdaySection>
          <SectionHeading kicker="On the day">Their year</SectionHeading>
          <Para size="support">
            On the morning itself, {day.first_name}&rsquo;s year is here: the moments you kept with
            photographs, the prayers answered and the challenges finished since their last birthday.
          </Para>
        </BirthdaySection>
      ) : null}

      {!onHome && received?.last_wish ? (
        <BirthdaySection id="last-wish">
          <SectionHeading kicker={longDate(received.last_wish.birthday)} sub="Only you can see it.">
            What you wished for
          </SectionHeading>
          <p className="m-0 whitespace-pre-wrap font-text text-[22px] italic leading-[1.5] text-ink [overflow-wrap:anywhere]">
            {received.last_wish.text}
          </p>
        </BirthdaySection>
      ) : null}

      <Blessing
        on={day.on}
        name={day.first_name}
        title="For the year ahead"
        sub={
          from ? `${from} can pray it over you today.` : "A prayer for the year that starts today."
        }
      />

      <PastBirthdayLetters
        letters={day.past}
        nameOf={nameOf}
        title="Birthday letters from other years"
      />

      {!onHome && from ? (
        <NotesSoFar
          received={received}
          from={from}
          timezone={couple.timezone}
          onOpen={onOpen}
          collapsed
        />
      ) : null}

      <div className="mt-14 flex flex-col gap-1">
        <Button icon="image" variant="secondary" onClick={() => setKeeping(true)}>
          Keep a memory of today
        </Button>
        {preview ? (
          <Button variant="text" onClick={() => setEnding(true)}>
            See how the day ends
          </Button>
        ) : null}
      </div>

      {keeping ? (
        <OnTop>
          <MemoryComposer
            open
            onClose={() => setKeeping(false)}
            onPhotoFailed={() => setKeeping(false)}
            title={`${day.first_name}’s birthday`}
          />
        </OnTop>
      ) : null}
      {ending ? (
        <OnTop>
          <CandleEnd name={day.first_name} onWish={() => {}} onClose={() => setEnding(false)} />
        </OnTop>
      ) : null}
      {replay ? (
        <OnTop>
          <BirthdayOpening
            day={day}
            from={from}
            received={received}
            stay={preview}
            onClose={() => setReplay(false)}
          />
        </OnTop>
      ) : null}
    </>
  );
}

/**
 * My partner's birthday, from my side: the cheer to send, the letter I
 * wrote (open for them now, read-only for me), a blessing to pray over
 * them, and the letters I wrote in other years. `compact` is Home's
 * version: the letter as a line and a way into their day instead.
 */
export function PartnerDay({
  day,
  couple,
  compact = false,
}: {
  day: BirthdayDay;
  couple: Couple;
  compact?: boolean;
}) {
  const [keeping, setKeeping] = useState(false);
  const surprises = useBirthdaySurprises();
  const plan = surprises.data?.for_partner;
  const me = firstOf(couple.me.display_name);
  const first = day.first_name;

  return (
    <>
      <BirthdayHero
        kicker={weekdayDate(day.on)}
        lead="Today is"
        name={`${first}’s birthday`}
        sub={
          day.turning
            ? `${first} is ${ageWords(day.turning).toLowerCase()} today.`
            : "Make it a good one."
        }
      >
        <CheerButton first={first} className="mt-7 max-w-[360px]" />
      </BirthdayHero>

      {compact ? (
        <div className="mt-8 flex flex-col gap-3">
          {day.letter ? (
            <Link
              href={`${routes.birthday()}#letter`}
              className="press pebble flex items-center gap-4 px-5 py-4 text-ink no-underline"
            >
              <Icon name="letter" size={22} className="shrink-0 text-plum" />
              <span className="flex grow flex-col">
                <span className="text-[16px] font-semibold">Your letter has opened</span>
                <span className="text-support text-stone">{first} can read it now</span>
              </span>
              <Icon name="right" size={18} className="text-stone" />
            </Link>
          ) : null}
          <LinkButton href={routes.birthday()} variant="secondary">
            Open {first}&rsquo;s day
          </LinkButton>
        </div>
      ) : (
        <>
          {plan?.birthday === day.on ? (
            <PlanOnTheDay plan={plan} className="mt-8 md:max-w-[440px]" />
          ) : null}
          {day.letter ? (
            <BirthdaySection id="letter">
              <SectionHeading kicker="Your letter" sub="It opened at midnight. It’s theirs now.">
                To {first}
              </SectionHeading>
              <LetterPaper tone="birthday" letter={day.letter} from={me} to={first} />
            </BirthdaySection>
          ) : null}

          <Blessing
            on={day.on}
            name={first}
            title={`For ${first}’s year ahead`}
            sub="Pray it over them today, out loud if you can."
          />

          <PastBirthdayLetters
            letters={day.past}
            nameOf={namer(couple)}
            title="Your letters from other years"
          />

          <div className="mt-14 flex flex-col gap-1">
            <Button icon="image" variant="secondary" onClick={() => setKeeping(true)}>
              Keep a memory of today
            </Button>
          </div>
          {keeping ? (
            <OnTop>
              <MemoryComposer
                open
                onClose={() => setKeeping(false)}
                onPhotoFailed={() => setKeeping(false)}
                title={`${first}’s birthday`}
              />
            </OnTop>
          ) : null}
        </>
      )}
    </>
  );
}

/**
 * The writer's preview of the partner's Home in the days before: the gift,
 * the count, and the next note they'll wake up to. Opened here only.
 */
export function WeekPreview({
  day,
  couple,
  onPeek,
}: {
  day: BirthdayDay;
  couple: Couple;
  onPeek: () => void;
}) {
  const plan = useBirthdaySurprises().data?.for_partner;
  const [read, setRead] = useState(false);
  const from = firstOf(couple.me.display_name);
  const notes = plan?.birthday === day.on ? plan.notes : [];
  const note = notes.find((n) => isSealed(n, new Date())) ?? notes.at(-1);
  return (
    <>
      <WeekHero
        day={day}
        days={Math.min(Math.max(day.days_until, 1), 7)}
        greeting={`Good morning, ${day.first_name}`}
        onPeek={onPeek}
      />
      {note ? (
        <NoteCard
          note={{ ...note, opened_at: read ? note.opens_at : null }}
          from={from}
          timezone={couple.timezone}
          another={null}
          onOpen={() => setRead(true)}
        />
      ) : plan?.writable ? (
        <div className="pebble mt-6 flex flex-col items-start p-[22px]">
          <h2 className="m-0 font-text text-section">No notes yet</h2>
          <Para className="mt-1.5">
            Write one for a morning and it waits here, sealed, for {day.first_name} to break open.
          </Para>
          <LinkButton href={routes.birthdayPlan} variant="secondary" className="mt-4">
            Write a note
          </LinkButton>
        </div>
      ) : null}
      <p className="m-0 mt-6 text-support text-stone">
        A preview of the top of {day.first_name}&rsquo;s Home in the days before. The rest of Home
        follows underneath. Only you can see this, and nothing is sent.
      </p>
    </>
  );
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "Friday 14 March · turning thirty", or just the date. */
const dateLine = (d: BirthdayDay) =>
  `${weekdayDate(d.on)}${d.turning ? ` · turning ${ageWords(d.turning).toLowerCase()}` : ""}`;

/**
 * Any other day: the next birthday, counted down, and — for the writer, in
 * the fortnight before the partner's — the letter. My own birthday is shown
 * as a date and nothing more: whether a letter is waiting for me is the one
 * thing this page must never say.
 */
export function NotToday({
  mine,
  partner,
  couple,
}: {
  mine: BirthdayDay | null;
  partner: BirthdayDay | null;
  couple: Couple;
}) {
  const nameOf = namer(couple);
  const partnerFirst = couple.partner ? firstOf(couple.partner.display_name) : null;
  const surprises = useBirthdaySurprises();
  const { mutate: openSurprise } = useOpenSurprise();
  const kept = useKeptBirthdays().data;
  const plan = surprises.data?.for_partner;
  const forMe = surprises.data?.for_me;
  const lead = [partner, mine]
    .filter((d): d is BirthdayDay => d !== null)
    .sort((a, b) => a.days_until - b.days_until)[0];

  if (!lead) {
    return (
      <section className="pt-[min(62vw,300px)] md:max-w-[400px] md:pt-12">
        <h1 className="m-0 font-text text-display">Birthdays will live here</h1>
        <Para size="lg" className="mt-3">
          Add your birthday and it becomes a day in here: a letter that opens that morning, and the
          year you had.
          {partnerFirst ? ` When ${partnerFirst} adds theirs, you can write them one too.` : ""}
        </Para>
        <LinkButton href={routes.settingsProfile} variant="secondary" className="mt-6">
          Add your birthday
        </LinkButton>
      </section>
    );
  }

  const leadIsMine = lead === mine;
  const keptMine = kept ? <KeptBirthdayList kept={kept.mine} /> : null;
  const keptTheirs =
    kept && partnerFirst ? <KeptBirthdayList kept={kept.partner} of={partnerFirst} /> : null;
  return (
    <>
      <BirthdayHero
        kicker="Birthdays"
        lead={leadIsMine ? "Your birthday is" : `${lead.first_name}’s birthday is`}
        name={capital(whenLabel(lead.days_until))}
        sub={dateLine(lead)}
      />

      {/* Fresh from the day, it leads; after that it waits below what's still to come. */}
      {justHad(mine) ? keptMine : null}
      {justHad(partner) ? keptTheirs : null}

      {/* Only what has opened: the server sends nothing of what's still sealed. */}
      {mine && partnerFirst && forMe?.birthday === mine.on ? (
        <NotesSoFar
          received={forMe}
          from={partnerFirst}
          timezone={couple.timezone}
          onOpen={openSurprise}
        />
      ) : null}

      {partner ? (
        <BirthdaySection id="letter">
          <SectionHeading
            kicker={leadIsMine ? dateLine(partner) : "A letter for the day"}
            sub={
              leadIsMine
                ? `${capital(whenLabel(partner.days_until))}.`
                : "It stays sealed until the morning of their birthday."
            }
          >
            {leadIsMine ? `${partner.first_name}’s birthday` : `For ${partner.first_name}`}
          </SectionHeading>
          <WritingOpens partner={partner} />
          <BirthdayAhead partner={partner} plan={plan} todayIso={coupleToday(couple)} />
          {partner.letter || partner.writable || plan?.birthday === partner.on ? (
            <div className="mt-3 flex flex-col items-start">
              <Link
                href={routes.birthday({ preview: true })}
                className="press inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-plum no-underline"
              >
                See what {partner.first_name} will see <Icon name="right" size={16} />
              </Link>
              <Link
                href={routes.birthday({ preview: "week" })}
                className="press inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-plum no-underline"
              >
                See the days before it <Icon name="right" size={16} />
              </Link>
            </div>
          ) : null}
        </BirthdaySection>
      ) : partnerFirst ? (
        <BirthdaySection>
          <SectionHeading kicker="Their birthday">{partnerFirst}</SectionHeading>
          <Para size="support">
            {partnerFirst} hasn&rsquo;t added a birthday yet. Once they do, you can write them a
            letter that opens on the morning.
          </Para>
        </BirthdaySection>
      ) : null}

      {mine && !leadIsMine ? (
        <BirthdaySection>
          <SectionHeading kicker={dateLine(mine)} sub={`${capital(whenLabel(mine.days_until))}.`}>
            Your birthday
          </SectionHeading>
        </BirthdaySection>
      ) : null}
      {!mine ? (
        <BirthdaySection>
          <SectionHeading kicker="Your birthday">Not added yet</SectionHeading>
          <Para size="support">Add it, and your day will be marked here.</Para>
          <LinkButton href={routes.settingsProfile} variant="secondary" className="mt-4">
            Add your birthday
          </LinkButton>
        </BirthdaySection>
      ) : null}

      {justHad(mine) ? null : keptMine}
      {justHad(partner) ? null : keptTheirs}

      {/* Every letter is with the rest of its day above, once those have loaded. */}
      {mine && !kept ? (
        <PastBirthdayLetters letters={mine.past} nameOf={nameOf} title="Letters you were given" />
      ) : null}
      {partner && !kept ? (
        <PastBirthdayLetters
          letters={partner.past}
          nameOf={nameOf}
          title={`Letters you wrote ${partner.first_name}`}
        />
      ) : null}
    </>
  );
}

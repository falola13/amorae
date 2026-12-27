"use client";

import Link from "next/link";
import { useState } from "react";

import { Icon } from "@/components/icons";
import { Main } from "@/components/layout/screen";
import {
  Alert,
  Button,
  LinkButton,
  Micro,
  Para,
  Row,
  Section,
  cx,
  Skeleton,
} from "@/components/ui/kit";
import { isAbsence } from "@/lib/api/envelope";
import { readableMessage } from "@/lib/query/client";
import { whenLabel, yearsWord } from "@/features/anniversary/derive";
import { useAnniversary } from "@/features/anniversary/hooks";
import { birthdayToday, letterCard, localParts } from "@/features/birthday/derive";
import { BirthdayArt } from "@/features/birthday/art";
import { WeekHero } from "@/features/birthday/hero";
import { useBirthday, useBirthdaySurprises } from "@/features/birthday/hooks";
import { PlanRow } from "@/features/birthday/plan";
import { LetterAhead } from "@/features/birthday/sections";
import { NoteHomeCard } from "@/features/birthday/surprises";
import { useCouple } from "@/features/couple/hooks";
import { nudgeLine, nudgesToday } from "@/features/notifications/derive";
import { useInbox } from "@/features/notifications/hooks";
import { useAnswered, useTodayRequests, useWeek } from "@/features/prayers/hooks";
import { SeasonCountdown } from "@/features/season/components";
import { Snowfall } from "@/features/season/decor";
import { useSeason, useSnowOn } from "@/features/season/hooks";
import { usePrefs } from "@/features/settings/hooks";
import { HomeAdd } from "./add-sheet";
import { AnniversaryHome } from "./anniversary-home";
import { BirthdayHome } from "./birthday-home";
import { HomeChallengeCard } from "./challenge-card";
import { goalNothingYet } from "@/features/together/goals";
import { homeChallengeRows } from "@/features/together/challenges";
import { OnThisDay } from "./on-this-day";
import { TodaysPrayer } from "./todays-prayer";
import { QuestionCard } from "./question-card";
import { HomeIdea } from "./home-idea";
import { HomeNotice } from "./home-notice";
import { eventPhase, nowLabel } from "@/features/together/events";
import {
  useActiveChallenges,
  useEvents,
  useGoals,
  useMilestones,
  useNudge,
} from "@/features/together/hooks";
import {
  celebrationCopy,
  daysAwayLabel,
  todaysMilestones,
  upcomingMilestones,
} from "@/features/together/milestones";
import type {
  AnsweredPrayer,
  Anniversary,
  BirthdayDay,
  Milestone,
  PrayerWeek,
} from "@/lib/api/types";
import {
  activeGoal,
  answeredToday,
  isAlone,
  nextUpcomingEvent,
  reminderLabel,
  todayEvent,
  upcomingEvents,
} from "./derive";
import {
  greeting,
  iso,
  naira,
  partOfDay,
  range,
  relativeDay,
  time12,
  weekdayDate,
} from "@/lib/dates";
import { routes } from "@/lib/routes";
import { today } from "@/lib/today";

export function HomeScreen() {
  const couple = useCouple();
  const week = useWeek();
  const events = useEvents();
  const goals = useGoals();
  const challenges = useActiveChallenges();
  // data ?? [] below would make a failed fetch look identical to an empty week, so track it separately.
  const eventsBroke = events.isError && !isAbsence(events.error);
  const goalsBroke = goals.isError && !isAbsence(goals.error);
  const prefs = usePrefs();
  const milestones = useMilestones();
  const inbox = useInbox();
  const anniversary = useAnniversary();
  const birthdays = useBirthday();
  const surprises = useBirthdaySurprises();
  const requests = useTodayRequests();
  const answered = useAnswered();
  // Bumped by the "+" sheet's "Ask ... to pray for you" to open the request box.
  const [askToken, setAskToken] = useState(0);
  // Persists (no auto-dismiss) since it flags a photo that still needs re-uploading.
  const [photoFailed, setPhotoFailed] = useState(false);
  // How often the wrapped gift has been tried, in my birthday week.
  const [peeks, setPeeks] = useState(0);
  const unread = inbox.data?.unread ?? 0;
  const now = today();
  const todayIso = iso(now);
  const season = useSeason(todayIso);
  const snowing = useSnowOn() && season !== null;

  // Renders only once couple has loaded; other sources can fail independently.
  const coupleData = couple.data;
  const w = week.data;
  // A birthday changes the whole screen, so wait for its first answer rather than
  // show the ordinary Home and swap it. A failed try stops the wait.
  const birthdayPending = birthdays.isLoading && birthdays.failureCount === 0;
  if (!coupleData || (!w && week.fetchStatus === "fetching") || birthdayPending) {
    return (
      <Main>
        <div className="pt-4">
          <Skeleton lines={4} />
        </div>
      </Main>
    );
  }

  const me = coupleData.me;
  const partner = coupleData.partner?.display_name ?? "your partner";
  // Not a failure — no week exists until there's a partner; see isAlone.
  const alone = isAlone(Boolean(coupleData.partner), week.error);
  const upcoming = upcomingEvents(events.data ?? [], now);
  const todays = todayEvent(upcoming, todayIso, now);
  const nextEvent = nextUpcomingEvent(upcoming, todayIso, now);
  const goal = activeGoal(goals.data ?? []);
  const reminder = reminderLabel(prefs.data);

  const weekPrompt =
    w && w.status !== "published" ? <WeekPrompt week={w} meId={me.id} partner={partner} /> : null;

  // The anniversary takes Home over for the day — not a new colour on the
  // usual screen, a different one (anniversary-home.tsx).
  const theDay = anniversary.data?.days_until === 0 && !alone;
  if (theDay && anniversary.data) {
    return (
      <AnniversaryHome
        a={anniversary.data}
        couple={coupleData}
        todayIso={todayIso}
        todays={upcoming.filter((e) => e.date === todayIso)}
        nextEvent={nextEvent && nextEvent.date !== todayIso ? nextEvent : null}
        goal={goal}
        week={w}
        weekPrompt={weekPrompt}
        unread={unread}
      />
    );
  }

  // A birthday does the same, the anniversary first if they share a day.
  // Mine takes Home even before a partner joins; theirs needs them here.
  const whose = birthdayToday(birthdays.data);
  const birthday =
    whose === "mine"
      ? birthdays.data?.mine
      : whose === "partner" && !alone
        ? birthdays.data?.partner
        : null;
  if (whose && birthday) {
    return (
      <BirthdayHome
        whose={whose}
        day={birthday}
        couple={coupleData}
        todayIso={todayIso}
        nextEvent={nextEvent && nextEvent.date !== todayIso ? nextEvent : null}
        goal={goal}
        week={w}
        weekPrompt={weekPrompt}
        unread={unread}
      />
    );
  }
  // The partner's birthday, for the one who can write to them. Never mine:
  // the birthday person sees no sign of a letter before the day.
  const writerBirthday = alone ? null : (birthdays.data?.partner ?? null);
  // The birthday week: the plan only ever reaches the writer, and a note only
  // reaches the birthday person once it has opened (both decided by the server).
  const plan = alone ? null : surprises.data?.for_partner;
  const received = alone ? null : surprises.data?.for_me;
  // The week before mine: the wrapped gift and the count lead Home, and the
  // season's snow and countdown wait. One occasion at a time.
  const mine = birthdays.data?.mine;
  const myWeek = !alone && mine && mine.days_until >= 1 && mine.days_until <= 7 ? mine : null;
  const coupleToday = localParts(now.toISOString(), coupleData.timezone).date;

  const challengeRows = homeChallengeRows(challenges.data);
  const alsoToday =
    todays || challengeRows.length > 0 ? (
      <Section label="Also today" className="mt-8">
        {todays ? (
          // Ruled above and below rather than boxed: there is only one leaf a screen.
          <Link
            href={routes.event(todays.id)}
            className="press pebble mt-2 flex items-center gap-4 px-[22px] py-[18px] text-ink no-underline"
          >
            <span className="flex grow flex-col gap-0.5">
              <Micro>{partOfDay(todays.start_time)}</Micro>
              <span className="mt-1 font-text text-section not-italic">{todays.title}</span>
              <span className="text-support text-stone">
                {eventPhase(todays, now) === "ongoing"
                  ? nowLabel(todays)
                  : time12(todays.start_time)}
                {(eventPhase(todays, now) === "ongoing" || todays.start_time) && todays.location
                  ? " · "
                  : ""}
                {todays.location ?? ""}
              </span>
            </span>
            <Icon name="right" size={18} className="text-stone" />
          </Link>
        ) : null}
        <HomeChallengeCard partner={partner} embedded />
      </Section>
    ) : (
      // The note sheet outlives the card, so it stays mounted.
      <HomeChallengeCard partner={partner} embedded />
    );

  const comingUp =
    eventsBroke || goalsBroke || nextEvent || goal ? (
      <Section label="Coming up" className="mt-8">
        {eventsBroke ? (
          <Row
            icon="alert"
            title="Plans didn’t load"
            sub="Open events to try again"
            href={routes.events}
          />
        ) : nextEvent ? (
          <Row
            title={<span className="font-text text-bodylg font-normal">{nextEvent.title}</span>}
            sub={`${relativeDay(nextEvent.date, todayIso)}${nextEvent.start_time ? `, ${time12(nextEvent.start_time)}` : ""}`}
            href={routes.event(nextEvent.id)}
          />
        ) : null}
        {goalsBroke ? (
          <Row
            icon="alert"
            title="Goals didn’t load"
            sub="Open goals to try again"
            href={routes.goals}
          />
        ) : goal ? (
          <Row
            title={<span className="font-text text-bodylg font-normal">{goal.goal.title}</span>}
            sub={
              goal.total === 0
                ? goalNothingYet(goal.goal)
                : goal.goal.unit === "naira"
                  ? `${naira(goal.total)} so far`
                  : `${goal.total} of ${goal.goal.target} ${goal.goal.unit_label ?? ""}`
            }
            href={routes.goal(goal.goal.id)}
          />
        ) : null}
      </Section>
    ) : null;

  return (
    <>
      {myWeek ? <BirthdayArt peeks={peeks} /> : null}
      <Main>
        {/* The header: masthead and, in season, the countdown, with the snow
          falling behind them from the very top of the screen. */}
        <div className="relative">
          {snowing && !myWeek ? (
            <Snowfall className="absolute -inset-x-6 bottom-0 top-[calc(-8px-var(--safe-top))] md:-inset-x-8" />
          ) : null}
          <div className="relative flex items-start justify-between pt-1.5">
            {myWeek ? null : (
              <div>
                <Micro>{weekdayDate(todayIso)}</Micro>
                {/* The masthead: a tab root has no back button, so the display title leads. */}
                <h1 className="m-0 mt-3 font-text text-display">
                  <span className="font-light italic text-stone">{greeting(now)},</span>
                  <br />
                  {alone ? me.display_name : `${me.display_name} & ${partner}`}
                </h1>
              </div>
            )}
            <div
              data-over-art={myWeek ? undefined : true}
              data-over-photo={myWeek ? true : undefined}
              className={cx("-mr-2 flex items-center", myWeek ? "ml-auto gap-2" : "gap-1")}
            >
              <Link
                href={routes.inbox}
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                className="press relative flex h-11 w-11 items-center justify-center rounded-full text-ink"
              >
                <Icon name="bell" size={22} />
                {unread > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-plum"
                  />
                ) : null}
              </Link>
              <HomeAdd
                first={partner.split(" ")[0]}
                canAsk={!alone && Boolean(requests.data) && !requests.data?.mine?.prayed_at}
                onAsk={() => setAskToken((n) => n + 1)}
                onPhotoFailed={() => setPhotoFailed(true)}
              />
            </div>
          </div>
          {myWeek ? (
            <WeekHero
              day={myWeek}
              days={myWeek.days_until}
              greeting={`${greeting(now)}, ${me.display_name.split(" ")[0]}`}
              onPeek={() => setPeeks((n) => n + 1)}
            />
          ) : null}
          {/* When something is waiting on you, say so before anything else: one notice, the most important. */}
          {alone ? null : <HomeNotice partner={partner} meId={me.id} />}
          {season && !myWeek ? <SeasonCountdown season={season} /> : null}
        </div>
        {/* This morning's birthday note, when one has opened for me: first, but a card, not the screen. */}
        {received ? (
          <NoteHomeCard
            received={received}
            from={partner.split(" ")[0]}
            timezone={coupleData.timezone}
          />
        ) : null}
        {/* An idea for the two of you: a sheet the first time, then this quiet card. */}
        {alone ? null : <HomeIdea partner={partner} />}

        {photoFailed ? (
          <div className="mt-3 flex flex-col gap-1.5">
            <Alert message="The moment was saved, but the photo didn’t upload." />
            <button
              type="button"
              onClick={() => setPhotoFailed(false)}
              className="press self-start px-1 text-[15px] font-semibold text-plum"
            >
              Got it
            </button>
          </div>
        ) : null}

        {/* Thought of you, and thinking of them, together under the masthead. */}
        {coupleData.partner ? (
          <Nudge partner={partner} received={nudgesToday(inbox.data?.items ?? [], todayIso)} />
        ) : null}

        {!alone ? (
          <AnsweredNow
            items={answeredToday(answered.data ?? [], todayIso)}
            meId={me.id}
            meName={me.display_name}
            partner={partner}
          />
        ) : null}

        <Celebrations
          // My own countdown is the top of the screen in my week.
          milestones={(milestones.data ?? []).filter(
            (m) => !(myWeek && m.source === "birthday" && m.about === me.id),
          )}
          meId={me.id}
          partner={partner}
          todayIso={todayIso}
          anniversary={anniversary.data}
          writerBirthday={writerBirthday}
        />
        {anniversary.data && !alone ? (
          <AnniversaryAhead a={anniversary.data} partner={partner} />
        ) : null}
        {writerBirthday && letterCard(writerBirthday) ? (
          <LetterAhead partner={writerBirthday} className="mt-4" />
        ) : null}
        {writerBirthday && plan?.birthday === writerBirthday.on ? (
          <PlanRow plan={plan} todayIso={coupleToday} className="mt-3" />
        ) : null}

        {alone ? (
          <>
            {/* The one raised leaf: the thing someone is waiting on. */}
            <div className="pebble mt-8 flex flex-col items-start p-[22px]">
              <Micro>Just you, so far</Micro>
              <h2 className="m-0 mt-2 font-text text-section">Amorae is for two.</h2>
              <Para className="mt-1.5">
                The week&rsquo;s prayers, the plans, the things you keep &mdash; none of it starts
                until {partner} is here too.
              </Para>
              <LinkButton href={routes.invite} className="mt-4">
                Invite them
              </LinkButton>
            </div>
            {comingUp}
          </>
        ) : (
          <div className="flex flex-col lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
            <div className="flex flex-col">
              <TodaysPrayer
                couple={coupleData}
                season={season}
                week={w}
                reminder={prefs.data ? reminder : null}
                askToken={askToken}
                weekPrompt={(raised) =>
                  w && w.status !== "published" ? (
                    <WeekPrompt week={w} meId={me.id} partner={partner} raised={raised} />
                  ) : null
                }
              />
              <QuestionCard partner={partner} />
              <OnThisDay todayIso={todayIso} />
            </div>
            <div className="flex flex-col">
              {alsoToday}
              {comingUp}
            </div>
          </div>
        )}
      </Main>
    </>
  );
}

/** A prayer marked answered today, ruled in under the masthead: the latest,
 *  with a link to the rest. Nothing renders on a day nothing was answered. */
function AnsweredNow({
  items,
  meId,
  meName,
  partner,
}: {
  items: AnsweredPrayer[];
  meId: string;
  meName: string;
  partner: string;
}) {
  const [latest, ...more] = items;
  if (!latest) return null;
  const who = (latest.answered_by === meId ? meName : partner).split(" ")[0];
  const at = latest.answered_at ? new Date(latest.answered_at) : null;
  const when = at ? ` · ${time12(`${at.getHours()}:${at.getMinutes()}`)}` : "";
  return (
    <div className="mt-6 flex flex-col items-start py-4">
      <span className="text-micro font-semibold uppercase text-green">Answered today</span>
      <h2 className="m-0 mt-2 font-text text-title">{latest.title}</h2>
      {latest.answer_note ? (
        <p className="m-0 mt-1 font-text text-bodylg italic leading-[1.45]">
          {`“${latest.answer_note}”`}
        </p>
      ) : null}
      <span className="mt-2 text-support text-stone">
        {who} marked it{when}
      </span>
      {more.length > 0 ? (
        <Link
          href={routes.prayersAnswered}
          className="press -mb-2 mt-1 flex h-11 items-center text-support font-semibold text-plum no-underline"
        >
          +{more.length} more
        </Link>
      ) : null}
    </div>
  );
}

/** What's today, and what's coming in the week ahead — a ruled block per date
 *  happening today (stacked if there's more than one), a countdown to the
 *  nearest one still to come, then a slim row for each after it. Nothing
 *  renders when there's nothing to say. */
function Celebrations({
  milestones,
  meId,
  partner,
  todayIso,
  anniversary,
  writerBirthday,
}: {
  milestones: Milestone[];
  meId: string;
  partner: string;
  todayIso: string;
  anniversary?: Anniversary;
  writerBirthday?: BirthdayDay | null;
}) {
  const todays = todaysMilestones(milestones, todayIso);
  // The anniversary's own card (AnniversaryAhead) says it, with the letters;
  // so does the partner's birthday's (LetterAhead) while a letter can be written.
  const soon = upcomingMilestones(milestones, todayIso).filter(
    (m) =>
      !(anniversary && m.source === "anniversary" && aheadShown(anniversary)) &&
      !(
        writerBirthday &&
        m.source === "birthday" &&
        m.about === writerBirthday.person_id &&
        letterCard(writerBirthday)
      ),
  );
  if (todays.length === 0 && soon.length === 0) return null;
  const [next, ...later] = soon;
  return (
    <div className="mt-6 flex flex-col gap-3">
      {todays.map((m) => {
        const { title, sub } = celebrationCopy(m, todayIso, meId, partner);
        if (m.source === "anniversary" && anniversary?.days_until === 0) {
          return (
            <Link
              key={m.id}
              href={routes.ourDay()}
              className="press relative flex items-center gap-5 overflow-hidden rounded-[26px] bg-keepsake px-6 py-6 text-[#fbeef2] no-underline shadow-[0_24px_50px_-30px_rgba(61,20,40,0.7)]"
            >
              <span className="lining font-serif text-[92px] font-semibold leading-[0.8] tracking-[-0.04em]">
                <span className="animate-shimmer text-foil">{anniversary.years}</span>
              </span>
              <span className="flex grow flex-col">
                <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#e9c886]">
                  Happy anniversary
                </span>
                <span className="mt-1 font-serif text-[27px] font-medium italic leading-[1.1]">
                  {anniversary.years === 1 ? "year" : "years"} together today
                </span>
                <span className="mt-2 text-[14px] text-[#f0cbd8]">
                  {anniversary.theirs
                    ? `${partner.split(" ")[0]} wrote you a letter`
                    : "Your day is waiting"}{" "}
                  &rarr;
                </span>
              </span>
            </Link>
          );
        }
        // Today's date, set between rules in the serif rather than on a
        // gradient card: an everyday screen keeps everyday stock.
        return (
          <div key={m.id} className="pebble flex flex-col items-start p-[22px]">
            <h2 className="m-0 font-text text-title text-ink">{title}</h2>
            {sub ? <Para className="mt-1">{sub}</Para> : null}
          </div>
        );
      })}
      {next ? (
        // The nearest date as a countdown: the figure is the point, so it is
        // the largest thing here, in ink (plum would be decoration).
        <Link
          href={routes.milestones}
          className="press pebble grid grid-cols-[auto_1fr] items-center gap-x-4 px-[22px] py-[18px] text-ink no-underline"
        >
          <span className="lining font-text text-[64px] font-light leading-[0.9] tracking-[-0.03em]">
            {next.days}
          </span>
          <span className="flex flex-col">
            <strong className="text-[16px] font-semibold leading-[1.35]">
              {next.days === 1 ? "day" : "days"} to {milestoneName(next, meId)}
            </strong>
            {next.sub ? <span className="text-support text-stone">{next.sub}</span> : null}
          </span>
        </Link>
      ) : null}
      {later.map((m) => (
        <Link
          key={m.id}
          href={routes.milestones}
          className="press -my-1 flex min-h-11 items-center py-1 text-ink no-underline"
        >
          <span className="text-support text-stone">
            {milestoneName(m, meId)} · {daysAwayLabel(m.days)}
          </span>
        </Link>
      ))}
    </div>
  );
}

/** The days before the anniversary when a letter can be written. */
const aheadShown = (a: Anniversary) => a.days_until > 0 && a.writable;

/** In the days before: the anniversary, and the letters — written, waiting, or not yet. */
function AnniversaryAhead({ a, partner }: { a: Anniversary; partner: string }) {
  if (!aheadShown(a)) return null;
  const first = partner.split(" ")[0];
  const line = a.theirs_sealed
    ? `${first} has written you something. It opens ${whenLabel(a.days_until)}.`
    : a.mine
      ? `Your letter is sealed until ${whenLabel(a.days_until) === "tomorrow" ? "tomorrow" : "the day"}.`
      : `Write ${first} a letter to open on the day.`;
  return (
    <Link
      href={routes.ourDay()}
      className="press mt-4 flex items-center gap-4 rounded-card bg-occasion px-5 py-4 text-ink no-underline"
    >
      <Icon name={a.theirs_sealed ? "letter" : "heart"} size={24} className="shrink-0 text-plum" />
      <span className="flex grow flex-col">
        <span className="text-[17px] font-semibold">
          {yearsWord(a.years)} {whenLabel(a.days_until)}
        </span>
        <span className="text-support text-stone">{line}</span>
      </span>
      <Icon name="right" size={18} className="text-stone" />
    </Link>
  );
}

/**
 * One tap, no message, nothing to reply to. It says what happened in place
 * rather than as a toast, including the refusals — that they are asleep, or
 * that today's three are spent — because those are the answer, not errors.
 */
function Nudge({
  partner,
  received,
}: {
  partner: string;
  received: { count: number; last: Date } | null;
}) {
  const nudge = useNudge();
  const [said, setSaid] = useState<string | null>(null);
  const first = partner.split(" ")[0];

  return (
    // One row: what they sent on the left, yours to send back on the right.
    // The button sits in a shrink-wrapped span because Button is full-width by
    // default and its own className can't override that.
    <div className="mt-3 flex items-center justify-between gap-x-3">
      {received ? (
        <p className="m-0 min-w-0 text-support text-stone" role="status">
          {nudgeLine(first, received.count, received.last)}
        </p>
      ) : null}
      {said ? (
        <p className="m-0 py-2 text-support text-stone" role="status">
          {said}
        </p>
      ) : (
        <span className="shrink-0">
          <Button
            variant="text"
            icon={received ? undefined : "together"}
            loading={nudge.isPending}
            className="w-auto px-0"
            onClick={() =>
              nudge.mutate(undefined, {
                onSuccess: ({ left }) =>
                  setSaid(
                    `${first} will know you were thinking of them. ${
                      left === 0 ? "That was today’s last." : `${left} more today.`
                    }`,
                  ),
                onError: (e) => setSaid(readableMessage(e)),
              })
            }
          >
            {/* Beside their line it's a reply, and the shorter label keeps the row whole. */}
            {received ? "Send one back" : `Thinking of ${first}`}
          </Button>
        </span>
      )}
    </div>
  );
}

/**
 * The week's prayers aren't shared yet. Once this was the whole of Home,
 * which hid everything else for days at a time; now it is the first card,
 * with the rest of the week underneath it.
 */
function WeekPrompt({
  week: w,
  meId,
  partner,
  raised = true,
}: {
  week: PrayerWeek;
  meId: string;
  partner: string;
  raised?: boolean;
}) {
  const first = partner.split(" ")[0];
  const mine = w.setter_id === meId;
  const waiting = w.status === "waiting";
  return (
    // The screen's one raised leaf while it shows, unless a request already is.
    <div
      className={cx(
        "flex flex-col items-start",
        raised ? "pebble mt-8 p-[22px]" : "pebble mt-3 p-[22px]",
      )}
    >
      <Micro className="lining">{range(w.week_start, w.week_end)}</Micro>
      <h2 className="m-0 mt-2 font-text text-section">
        {waiting
          ? `${first} is setting this week’s prayers`
          : mine
            ? "It’s your week to set the prayers"
            : `It’s ${first}’s turn this week`}
      </h2>
      <Para className="mt-1.5">
        {waiting
          ? "We’ll let you know the moment they’re shared."
          : mine
            ? `What would you like the two of you to pray about? ${first} will see them once you share.`
            : "You can still write it if you’d like to."}
      </Para>
      {waiting ? (
        <Link
          href={routes.prayerMode({ quiet: true })}
          className="press mt-3 inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-plum no-underline"
        >
          <Icon name="moon" size={18} /> Enter quiet prayer
        </Link>
      ) : (
        <LinkButton
          href={routes.prayersSet}
          variant={mine ? "primary" : "secondary"}
          className="mt-4"
        >
          {mine ? "Set this week’s prayers" : "Write or edit this week"}
        </LinkButton>
      )}
    </div>
  );
}

/** One's own birthday is "your birthday", not one's name in the third person. */
function milestoneName(m: Pick<Milestone, "source" | "about" | "title">, meId?: string) {
  return m.source === "birthday" && meId && m.about === meId ? "your birthday" : m.title;
}

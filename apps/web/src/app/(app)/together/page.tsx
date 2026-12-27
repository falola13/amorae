"use client";

import Link from "next/link";
import { useCouple } from "@/features/couple/hooks";
import {
  useAppreciations,
  useActiveChallenges,
  useEvents,
  useGoals,
  useMilestones,
} from "@/features/together/hooks";
import { activeGoal } from "@/features/home/derive";
import { useBirthday } from "@/features/birthday/hooks";
import { useAnniversary } from "@/features/anniversary/hooks";
import { ordinal, whenLabel } from "@/features/anniversary/derive";
import { useAnswered } from "@/features/prayers/hooks";
import { usePastQuestions } from "@/features/questions/hooks";
import { challengesLine } from "@/features/together/challenges";
import { eventPhase } from "@/features/together/events";
import type { Event } from "@/lib/api/types";
import { countdown, nextOccurrence } from "@/features/together/milestones";
import { iso, relativeDay, time12 } from "@/lib/dates";
import { isAbsence } from "@/lib/api/envelope";
import { routes } from "@/lib/routes";
import { Icon } from "@/components/icons";
import { today } from "@/lib/today";
import { Main } from "@/components/layout/screen";
import { Para, Row, Section, Title } from "@/components/ui/kit";

// A 404 from an unpaired couple is treated as "nothing yet", not an error.
function summary(
  query: { data: unknown; error: unknown; isError: boolean },
  line: string,
): string | undefined {
  if (query.data !== undefined) return line;
  if (!query.isError) return undefined;
  return isAbsence(query.error) ? line : "Couldn’t load just now";
}

export default function Together() {
  const couple = useCouple();
  const events = useEvents();
  const challenge = useActiveChallenges();
  const goals = useGoals();
  const birthdays = useBirthday();
  const milestones = useMilestones();
  const anniversary = useAnniversary();
  const answered = useAnswered();
  const appr = useAppreciations();
  const pastQuestions = usePastQuestions();
  const partner = couple.data?.partner?.display_name ?? "your partner";
  const todayIso = iso(today());

  const now = today();
  const phases = (events.data ?? []).map((e) => ({ e, phase: eventPhase(e, now) }));
  const byStart = (a: Event, b: Event) =>
    (a.date + (a.start_time ?? "")).localeCompare(b.date + (b.start_time ?? ""));
  const ongoingCount = phases.filter((x) => x.phase === "ongoing").length;
  const upcoming = phases
    .filter((x) => x.phase === "upcoming")
    .map((x) => x.e)
    .sort(byStart);
  const nextEvent = phases
    .filter((x) => x.phase !== "over")
    .map((x) => x.e)
    .sort(byStart)[0];
  const eventsLine = [
    ongoingCount ? `${ongoingCount} happening now` : "",
    upcoming.length ? `${upcoming.length} coming up` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // The shared calendar day, not "my first unanswered one" — the two of you
  // are on the same day now.
  const challengeLine = challengesLine(challenge.data ?? []);
  const lastAppreciated = (appr.data ?? [])[0];
  const goal = activeGoal(goals.data ?? []);
  const nextBirthday = [birthdays.data?.mine, birthdays.data?.partner]
    .flatMap((b) => (b ? [b] : []))
    .sort((a, b) => a.days_until - b.days_until)[0];
  const soonestDate = (milestones.data ?? [])
    .filter((d) => d.reminder)
    .map((d) => ({ ...d, next: nextOccurrence(d.date, todayIso) }))
    .sort((a, b) => a.next.localeCompare(b.next))[0];
  const answeredCount = (answered.data ?? []).length;
  // Days you both answered, from the first page of the archive, so a long run
  // reads "20+" rather than a number that quietly stops counting.
  const bothAnswered = (pastQuestions.data?.pages[0]?.items ?? []).filter(
    (d) => d.mine && d.theirs,
  ).length;
  const moreQuestions = Boolean(pastQuestions.data?.pages[0]?.next);

  return (
    <Main>
      <div data-over-art className="flex items-start justify-between pt-1.5">
        <div>
          <Title size="display">Together</Title>
          <Para size="support" className="mt-2">
            Everything we&rsquo;re building together.
          </Para>
        </div>
        <Link
          href={routes.eventNew()}
          aria-label="Add a plan"
          className="press -mr-2.5 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink"
        >
          <Icon name="plus" size={24} />
        </Link>
      </div>
      <div className="flex flex-col lg:grid lg:grid-cols-2 lg:gap-x-8">
        <Section label="Dates & plans" className="mt-8">
          <Row
            title="Calendar"
            sub={summary(
              events,
              nextEvent
                ? `${nextEvent.title} ${relativeDay(nextEvent.date, todayIso).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}${nextEvent.start_time ? ` at ${time12(nextEvent.start_time)}` : ""}`
                : "Nothing planned yet",
            )}
            href={routes.calendar}
          />
          <Row
            title="Events"
            sub={summary(events, eventsLine || "Add something you’d love to do")}
            href={routes.events}
          />
          <Row
            title="Important dates"
            sub={summary(
              milestones,
              soonestDate
                ? `${soonestDate.title} ${countdown(soonestDate.next, today()).toLowerCase()}`
                : "The dates that matter to us",
            )}
            href={routes.milestones}
          />
          {/* Always here, not only near the day: it's where last year's letters are kept. */}
          {anniversary.data ? (
            <Row
              title="Our anniversary"
              sub={
                anniversary.data.days_until === 0
                  ? "It’s today"
                  : `Our ${ordinal(anniversary.data.years)} in ${anniversary.data.days_until} ${anniversary.data.days_until === 1 ? "day" : "days"}${anniversary.data.past.length > 0 ? " · past letters" : ""}`
              }
              href={routes.ourDay()}
            />
          ) : null}
          <Row
            title="Birthdays"
            sub={summary(
              birthdays,
              nextBirthday
                ? `${nextBirthday === birthdays.data?.mine ? "You turn" : `${nextBirthday.first_name} turns`} a year older ${whenLabel(nextBirthday.days_until)}`
                : "Letters for the day, and the ones you’ve kept",
            )}
            href={routes.birthday()}
            last
          />
        </Section>
        <Section label="Kept" className="mt-8">
          <Row title="Memories" sub="Photos and days worth remembering" href={routes.memories} />
          <Row title="Journal" sub="Longer things, written down" href={routes.journal} last />
        </Section>
        <Section label="Working towards" className="mt-8">
          <Row
            title="Goals"
            sub={summary(goals, goal ? goal.goal.title : "Something to build together")}
            href={routes.goals}
          />
          <Row
            title="Challenges"
            sub={summary(challenge, challengeLine)}
            href={routes.challenges}
            last
          />
        </Section>
        <Section label="Between you" className="mb-6 mt-8">
          <Row
            title="Appreciation"
            sub={summary(
              appr,
              lastAppreciated
                ? `${lastAppreciated.from_id === couple.data?.me.id ? "You" : partner}, ${relativeDay(lastAppreciated.date, todayIso).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}`
                : "Something I appreciate about you",
            )}
            href={routes.appreciation}
          />
          <Row
            title="Past questions"
            sub={summary(
              pastQuestions,
              bothAnswered
                ? `${bothAnswered}${moreQuestions ? "+" : ""} ${bothAnswered === 1 && !moreQuestions ? "day" : "days"} you both answered`
                : "One question a day, sealed until you both answer",
            )}
            href={routes.questions}
          />
          <Row
            title="Answered prayers"
            sub={summary(
              answered,
              answeredCount ? `${answeredCount} so far` : "What you’ve prayed for, and seen happen",
            )}
            href={routes.prayersAnswered}
            last
          />
        </Section>
      </div>
    </Main>
  );
}

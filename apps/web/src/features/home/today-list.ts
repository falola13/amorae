import { noteOn } from "@/features/birthday/derive";
import { todaysPoints } from "@/features/prayers/derive";
import { isMarkable, isScheduled, MAX_ACTIVE, proposedToMe } from "@/features/together/challenges";
import { eventPhase, nowLabel } from "@/features/together/events";
import type {
  Anniversary,
  BirthdayDay,
  Challenge,
  Event,
  PrayerRequest,
  PrayerWeek,
  QuestionEntry,
  SurprisePlan,
} from "@/lib/api/types";
import { addDays, iso, parse, time12 } from "@/lib/dates";
import { routes } from "@/lib/routes";

/** Where a row leads: a section further down Home, or a screen of its own. */
export type TodayGoes = { section: TodaySection } | { href: string };
export type TodaySection = "today-question" | "today-request" | "today-challenges";

export interface TodayItem {
  key: string;
  title: string;
  sub?: string;
  done: boolean;
  goes: TodayGoes;
}

export interface TodayInput {
  meId: string;
  /** Partner's first name. */
  first: string;
  now: Date;
  todayIso: string;
  week?: PrayerWeek;
  theirRequest?: PrayerRequest | null;
  question?: QuestionEntry;
  /** Whether both answers have been read on this device. */
  answersRead: boolean;
  challenges?: readonly Challenge[];
  events?: readonly Event[];
  /** My partner's birthday, and what I am planning for it. Never my own. */
  birthday?: BirthdayDay | null;
  plan?: SurprisePlan | null;
  /** The couple's own date, which the birthday week keeps. */
  coupleToday: string;
  /** Theirs together, for reading when a note opens. */
  timezone: string;
  anniversary?: Anniversary;
}

/** From how many days before the day an unwritten letter is worth a row. */
const LETTER_SOON = 7;
/** A plan this close is the next thing, whatever else is waiting. */
const SOON_MS = 2 * 60 * 60 * 1000;

const quoted = (text: string) => `“${text}”`;

/**
 * What today holds for me, and only me: my partner's list is their own. In
 * the order worth doing them: a plan about to start, then whatever my partner
 * is waiting on, then my part of the day, then the plans still to come. What
 * is done sinks to the bottom, ticked, rather than disappearing.
 */
export function todayList(t: TodayInput): TodayItem[] {
  const waiting: TodayItem[] = [];
  const mine: TodayItem[] = [];
  const soon: TodayItem[] = [];
  const later: TodayItem[] = [];

  const proposal = proposedToMe(t.challenges, t.meId);
  if (proposal) {
    waiting.push({
      key: `proposal-${proposal.id}`,
      title: `Answer ${t.first}’s idea`,
      sub: `${quoted(proposal.title)} is waiting for your yes`,
      done: false,
      goes: { href: routes.challenge(proposal.id) },
    });
  }

  if (t.theirRequest) {
    const prayed = t.theirRequest.prayed_at !== null;
    waiting.push({
      key: "request",
      title: prayed ? `You prayed for ${t.first}` : `Pray for ${t.first}`,
      sub: prayed ? undefined : quoted(t.theirRequest.text),
      done: prayed,
      goes: { section: "today-request" },
    });
  }

  const q = t.question;
  if (q) {
    const goes: TodayGoes = { section: "today-question" };
    if (!q.mine) {
      (q.theirs_answered ? waiting : mine).push({
        key: "question",
        title: "Answer today’s question",
        sub: q.theirs_answered ? `${t.first} has. Yours opens them both.` : q.question,
        done: false,
        goes,
      });
    } else if (q.theirs && !t.answersRead) {
      waiting.push({
        key: "question",
        title: `Read what ${t.first} wrote`,
        sub: "Your answers are both open",
        done: false,
        goes: { href: routes.questionToday },
      });
    } else {
      mine.push({ key: "question", title: "Today’s question", done: true, goes });
    }
  }

  const w = t.week;
  if (w?.status === "published") {
    const total = todaysPoints(w).length;
    const done = w.my_completed.length;
    if (total > 0) {
      mine.push({
        key: "prayers",
        title: "Pray today’s prayers",
        sub:
          done > 0
            ? `${done} of ${total} so far`
            : w.partner_completed.length > 0
              ? `${t.first} has prayed already`
              : `${total} for today`,
        done: done >= total,
        goes: { href: routes.prayerMode() },
      });
    }
  } else if (w?.status === "draft" && w.setter_id === t.meId) {
    // The two of them can't begin until it's shared, so it is waited on too.
    waiting.push({
      key: "set-week",
      title: "Set this week’s prayers",
      sub: `It’s your turn. ${t.first} sees them once you share.`,
      done: false,
      goes: { href: routes.prayersSet },
    });
  }

  for (const c of (t.challenges ?? []).slice(0, MAX_ACTIVE + 1)) {
    if (c.status !== "active" || !isMarkable(c) || isScheduled(c)) continue;
    const day = c.days.find((d) => d.n === c.today_n);
    if (!day || !day.open || day.skipped) continue;
    mine.push({
      key: `challenge-${c.id}`,
      title: c.title,
      sub: day.done ? undefined : `Day ${day.n}: ${day.text}`,
      done: day.done,
      // Once marked, its row further down Home is gone.
      goes: day.done ? { href: routes.challenge(c.id) } : { section: "today-challenges" },
    });
  }

  const b = t.birthday;
  if (b && b.days_until > 0 && b.days_until <= LETTER_SOON) {
    if (b.writable && !b.letter) {
      mine.push({
        key: "birthday-letter",
        title: `Write ${b.first_name}’s birthday letter`,
        sub: b.days_until === 1 ? "It opens at midnight" : `It opens in ${b.days_until} days`,
        done: false,
        goes: { href: routes.birthdayLetter },
      });
    }
    const tomorrow = iso(addDays(parse(t.coupleToday), 1));
    const note = t.plan?.birthday === b.on ? noteOn(t.plan, tomorrow, t.timezone) : null;
    if (note) {
      mine.push({
        key: "birthday-note",
        title: note.written
          ? "Tomorrow’s note is sealed"
          : `Leave ${b.first_name} a note for the morning`,
        sub: note.written ? undefined : "It opens tomorrow at 7:00 am",
        done: note.written,
        goes: { href: routes.birthdayPlan },
      });
    }
  }

  const a = t.anniversary;
  if (a && a.writable && !a.mine && a.days_until > 0 && a.days_until <= LETTER_SOON) {
    mine.push({
      key: "anniversary-letter",
      title: `Write ${t.first} an anniversary letter`,
      sub: a.days_until === 1 ? "It opens tomorrow" : `It opens in ${a.days_until} days`,
      done: false,
      goes: { href: routes.ourDayLetter },
    });
  }

  const plans = (t.events ?? [])
    .filter(
      (e) =>
        e.date === t.todayIso &&
        !e.didnt_happen &&
        // Their own plans are on their list.
        (e.kind !== "mine" || !e.created_by || e.created_by === t.meId),
    )
    .sort((x, y) => (x.start_time ?? "").localeCompare(y.start_time ?? ""));
  for (const e of plans) {
    const phase = eventPhase(e, t.now);
    const starts = e.start_time ? new Date(`${e.date}T${e.start_time}`).getTime() : null;
    const near = starts !== null && starts - t.now.getTime() <= SOON_MS;
    (near ? soon : later).push({
      key: `event-${e.id}`,
      title: e.title,
      sub:
        phase === "over"
          ? undefined
          : [
              phase === "ongoing" && starts !== null ? nowLabel(e) : time12(e.start_time),
              e.location,
            ]
              .filter(Boolean)
              .join(" · ") || "Some time today",
      done: phase === "over",
      goes: { href: routes.event(e.id) },
    });
  }

  const all = [...soon, ...waiting, ...mine, ...later];
  return [...all.filter((i) => !i.done), ...all.filter((i) => i.done)];
}

const COUNTS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

/** The card's headline: how much is left, said the way a person would. */
export function todayHeadline(items: readonly TodayItem[], hour: number): string {
  const left = items.filter((i) => !i.done).length;
  const some = left < items.length;
  if (left === 0) {
    return hour < 12
      ? "All done, and it’s only morning"
      : hour < 17
        ? "All done. The rest is yours"
        : "All done. Rest well tonight";
  }
  const n = COUNTS[left] ?? String(left);
  if (some) return left === 1 ? "Just one left" : `${n} left`;
  return left === 1 ? "One little thing" : `${n} little things`;
}

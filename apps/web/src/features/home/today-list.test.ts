import { describe, expect, it } from "vitest";

import type {
  BirthdayDay,
  Challenge,
  Event,
  PrayerWeek,
  QuestionAnswer,
  QuestionEntry,
  SurprisePlan,
} from "@/lib/api/types";
import { todayHeadline, todayList, type TodayInput } from "./today-list";

// Ada's list, on Monday 10 March 2031 at ten in the morning. Ben is her partner.
const now = new Date(2031, 2, 10, 10, 0);
const input = (over: Partial<TodayInput> = {}): TodayInput => ({
  meId: "ada",
  first: "Ben",
  now,
  todayIso: "2031-03-10",
  coupleToday: "2031-03-10",
  timezone: "Africa/Lagos",
  answersRead: false,
  ...over,
});
const keysOf = (over: Partial<TodayInput>) => todayList(input(over)).map((i) => i.key);
const only = (over: Partial<TodayInput>) => {
  const items = todayList(input(over));
  expect(items).toHaveLength(1);
  return items[0];
};

const words = { text: "The sea", guess: "" } as QuestionAnswer;
const question = (over: Partial<QuestionEntry> = {}): QuestionEntry => ({
  asked_on: "2031-03-10",
  question: "Where would you go first?",
  mine: null,
  theirs: null,
  theirs_answered: false,
  can_guess: true,
  can_judge: false,
  judge_needs_yes: false,
  ...over,
});
const week = (over: Partial<PrayerWeek> = {}): PrayerWeek => ({
  id: "w1",
  week_start: "2031-03-09",
  week_end: "2031-03-15",
  setter_id: "ada",
  status: "published",
  points: ["p1", "p2"].map((id) => ({ id, weekdays: [] as number[] })) as PrayerWeek["points"],
  my_completed: [],
  partner_completed: [],
  today: "2031-03-10",
  days: [],
  ...over,
});
const challenge = (over: Partial<Challenge> = {}): Challenge => ({
  id: "c1",
  template: "",
  title: "No soda",
  status: "active",
  started_on: "2031-03-08",
  ended_at: null,
  today_n: 3,
  created_by: "ada",
  kind: "together",
  starts_in: 0,
  can_edit: true,
  days: [{ n: 3, text: "Water instead", open: true, done: false }] as Challenge["days"],
  ...over,
});
const event = (over: Partial<Event> = {}): Event => ({
  id: "e1",
  title: "Dinner",
  date: "2031-03-10",
  start_time: "19:00",
  reminders: [],
  checklist: [],
  done: false,
  didnt_happen: false,
  kind: "together",
  created_by: "ben",
  ...over,
});
const birthday = (over: Partial<BirthdayDay> = {}) =>
  ({
    first_name: "Ben",
    on: "2031-03-14",
    days_until: 4,
    writable: true,
    letter: null,
    ...over,
  }) as BirthdayDay;

describe("todayList", () => {
  it("is empty when the day holds nothing", () => {
    expect(todayList(input())).toEqual([]);
  });

  it("follows the question from unanswered to read", () => {
    expect(only({ question: question() })).toMatchObject({
      title: "Answer today’s question",
      sub: "Where would you go first?",
      done: false,
    });
    expect(only({ question: question({ theirs_answered: true }) }).sub).toBe(
      "Ben has. Yours opens them both.",
    );
    expect(only({ question: question({ mine: words }) }).done).toBe(true);
    const open = question({ mine: words, theirs: words, theirs_answered: true });
    expect(only({ question: open })).toMatchObject({ title: "Read what Ben wrote", done: false });
    expect(only({ question: open, answersRead: true }).done).toBe(true);
  });

  it("counts the week's prayers, and only asks the one whose turn it is to set them", () => {
    expect(only({ week: week() }).sub).toBe("2 for today");
    expect(only({ week: week({ partner_completed: ["p1"] }) }).sub).toBe("Ben has prayed already");
    expect(only({ week: week({ my_completed: ["p1"] }) })).toMatchObject({
      sub: "1 of 2 so far",
      done: false,
    });
    expect(only({ week: week({ my_completed: ["p1", "p2"] }) }).done).toBe(true);
    expect(only({ week: week({ points: [], status: "draft" }) }).title).toBe(
      "Set this week’s prayers",
    );
    expect(todayList(input({ week: week({ status: "draft", setter_id: "ben" }) }))).toEqual([]);
    expect(todayList(input({ week: week({ status: "waiting", setter_id: "ben" }) }))).toEqual([]);
    expect(todayList(input({ week: week({ points: [] }) }))).toEqual([]);
  });

  it("holds my challenges, not the ones that are my partner's alone", () => {
    expect(only({ challenges: [challenge()] }).sub).toBe("Day 3: Water instead");
    expect(
      todayList(input({ challenges: [challenge({ kind: "mine", can_edit: false })] })),
    ).toEqual([]);
    expect(todayList(input({ challenges: [challenge({ starts_in: 2, today_n: 0 })] }))).toEqual([]);
    const idea = challenge({ status: "proposed", created_by: "ben" });
    expect(only({ challenges: [idea] }).title).toBe("Answer Ben’s idea");
    expect(todayList(input({ challenges: [{ ...idea, created_by: "ada" }] }))).toEqual([]);
  });

  it("holds today's plans, not another day's, or one that is only my partner's", () => {
    expect(only({ events: [event({ location: "The pier" })] }).sub).toBe("7:00 pm · The pier");
    expect(only({ events: [event({ start_time: undefined })] }).sub).toBe("Some time today");
    expect(only({ events: [event({ start_time: "07:00", end_time: "08:00" })] }).done).toBe(true);
    expect(
      todayList(
        input({
          events: [
            event({ date: "2031-03-11" }),
            event({ kind: "mine" }),
            event({ didnt_happen: true }),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("readies the writer for a birthday near enough, and never says more once it is ready", () => {
    const plan = { birthday: "2031-03-14", note_dates: ["2031-03-11"], notes: [] };
    const both = todayList(input({ birthday: birthday(), plan: plan as unknown as SurprisePlan }));
    expect(both.map((i) => i.title)).toEqual([
      "Write Ben’s birthday letter",
      "Leave Ben a note for the morning",
    ]);
    expect(todayList(input({ birthday: birthday({ days_until: 8 }) }))).toEqual([]);
    expect(todayList(input({ birthday: birthday({ days_until: 0 }) }))).toEqual([]);
    expect(
      todayList(input({ birthday: birthday({ letter: {} as BirthdayDay["letter"] }) })),
    ).toEqual([]);
  });

  it("puts a plan about to start first, then whoever is waiting, and what is done last", () => {
    expect(
      keysOf({
        events: [event(), event({ id: "e2", start_time: "11:30" })],
        week: week({ my_completed: ["p1", "p2"] }),
        challenges: [challenge()],
        question: question({ theirs_answered: true }),
        theirRequest: { text: "My exam", asked_on: "", asked_at: "", prayed_at: null },
      }),
    ).toEqual(["event-e2", "request", "question", "challenge-c1", "event-e1", "prayers"]);
  });
});

describe("todayHeadline", () => {
  const items = (...done: boolean[]) => done.map((d) => ({ done: d }) as never);

  it("says how much is left", () => {
    expect(todayHeadline(items(false, false, false), 9)).toBe("Three little things");
    expect(todayHeadline(items(false), 9)).toBe("One little thing");
    expect(todayHeadline(items(false, false, true), 9)).toBe("Two left");
    expect(todayHeadline(items(false, true), 9)).toBe("Just one left");
  });

  it("closes the day by the hour", () => {
    expect(todayHeadline(items(true), 9)).toBe("All done, and it’s only morning");
    expect(todayHeadline(items(true), 14)).toBe("All done. The rest is yours");
    expect(todayHeadline(items(true), 21)).toBe("All done. Rest well tonight");
  });
});

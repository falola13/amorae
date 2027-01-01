import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/errors";
import type { AnsweredPrayer, Event, Goal, Memory, Milestone } from "@/lib/api/types";
import {
  answeredToday,
  comingUp,
  isAlone,
  onThisDay,
  todayEvent,
  upcomingEvents,
  yearsAgoLabel,
} from "./derive";

const apiError = (code: string) => new ApiError(409, code, "");

describe("isAlone", () => {
  it("is true with no partner, even though nothing failed", () => {
    expect(isAlone(false, undefined)).toBe(true);
  });

  it("is true when the API says so", () => {
    expect(isAlone(false, apiError("waiting_for_partner"))).toBe(true);
    expect(isAlone(true, apiError("waiting_for_partner"))).toBe(true);
  });

  it("is false once a partner is there and nothing is wrong", () => {
    expect(isAlone(true, undefined)).toBe(false);
  });

  it("does not mistake an unrelated failure for being alone", () => {
    expect(isAlone(true, apiError("internal_error"))).toBe(false);
    expect(isAlone(true, new Error("network"))).toBe(false);
  });
});

describe("upcomingEvents", () => {
  const ev = (o: Partial<Event>): Event => ({
    id: "1",
    title: "Dinner",
    date: "2026-09-30",
    reminders: [],
    checklist: [],
    done: false,
    didnt_happen: false,
    kind: "together",
    created_by: null,
    ...o,
  });
  const now = new Date(2026, 8, 30, 19, 0);

  it("keeps ongoing and upcoming events, earliest first, and drops over ones", () => {
    const list = [
      ev({ id: "late", start_time: "21:00" }),
      ev({ id: "now", start_time: "18:00", end_time: "21:00" }),
      ev({ id: "over", start_time: "10:00", end_time: "11:00" }),
      ev({ id: "done", start_time: "20:00", done: true }),
      ev({ id: "no", start_time: "20:00", didnt_happen: true }),
      ev({ id: "tomorrow", date: "2026-10-01" }),
    ];
    expect(upcomingEvents(list, now).map((e) => e.id)).toEqual(["now", "late", "tomorrow"]);
  });

  it("keeps a no-time event on its day and picks it as today's", () => {
    const up = upcomingEvents([ev({ id: "all-day" })], now);
    expect(todayEvent(up, "2026-09-30")?.id).toBe("all-day");
  });
});

describe("onThisDay", () => {
  const mem = (id: string, date: string): Memory => ({ id, title: id, date, has_photo: false });

  it("finds nothing when no earlier year shares the day", () => {
    expect(onThisDay([mem("a", "2025-11-14"), mem("b", "2026-11-15")], "2026-11-15")).toBeNull();
  });

  it("takes the most recent earlier year, and not this year's own", () => {
    const got = onThisDay(
      [mem("old", "2023-11-15"), mem("last", "2025-11-15"), mem("now", "2026-11-15")],
      "2026-11-15",
    );
    expect(got?.memory.id).toBe("last");
    expect(got?.yearsAgo).toBe(1);
  });

  it("brings a Feb 29 memory to Feb 28 in a year with no 29th, and to the 29th in a leap year", () => {
    const leap = mem("leap", "2024-02-29");
    expect(onThisDay([leap], "2027-02-28")?.yearsAgo).toBe(3);
    expect(onThisDay([leap], "2028-02-29")?.yearsAgo).toBe(4);
    expect(onThisDay([leap], "2027-03-01")).toBeNull();
  });
});

describe("yearsAgoLabel", () => {
  it("says a year, then counts", () => {
    expect(yearsAgoLabel(1)).toBe("A year ago today");
    expect(yearsAgoLabel(2)).toBe("2 years ago today");
  });
});

describe("answeredToday", () => {
  const p = (id: string, answered_at?: string, answered_on?: string): AnsweredPrayer => ({
    id,
    title: id,
    text: "",
    position: 0,
    weekdays: [],
    week_id: "w",
    week_start: "2026-11-09",
    answered_at,
    answered_on,
  });

  it("keeps only today's, latest first", () => {
    const items = [
      p("old", "2026-11-14T09:00:00Z", "2026-11-14"),
      p("early", "2026-11-15T07:00:00Z", "2026-11-15"),
      p("late", "2026-11-15T15:40:00Z", "2026-11-15"),
      p("never"),
    ];
    expect(answeredToday(items, "2026-11-15").map((x) => x.id)).toEqual(["late", "early"]);
  });

  it("prefers the couple's date over the instant's", () => {
    const items = [p("x", "2026-11-15T23:30:00Z", "2026-11-16")];
    expect(answeredToday(items, "2026-11-15")).toEqual([]);
    expect(answeredToday(items, "2026-11-16")).toHaveLength(1);
  });

  it("is empty when nothing was answered", () => {
    expect(answeredToday([], "2026-11-15")).toEqual([]);
  });
});

describe("comingUp", () => {
  const on = (id: string, date: string, more: Partial<Event> = {}) =>
    ({ id, title: id, date, reminders: [], checklist: [], done: false, ...more }) as Event;
  const goal = (id: string, more: Partial<Goal> = {}) =>
    ({ id, title: id, target: 200, unit: "count", progress: [], done: false, ...more }) as Goal;
  const birthday = {
    id: "b",
    title: "Ada’s birthday",
    date: "1996-01-10",
    source: "birthday",
    about: "ada",
  } as Milestone;
  const ask = (o: Partial<Parameters<typeof comingUp>[0]>) =>
    comingUp({
      upcoming: [],
      milestones: [],
      goals: [],
      todayIso: "2027-01-01",
      meId: "ben",
      ...o,
    });

  it("puts plans and dates in one line, nearest first, and goals after them", () => {
    const items = ask({
      upcoming: [on("dinner", "2027-01-04"), on("trip", "2027-02-20")],
      milestones: [birthday],
      goals: [goal("bible")],
    });
    expect(items.map((i) => i.title)).toEqual(["dinner", "Ada’s birthday", "trip", "bible"]);
    expect(items[1]).toMatchObject({ days: 9 });
  });

  it("leaves today's to the rest of Home, and far dates until they are near", () => {
    const far = { ...birthday, date: "1996-03-10" };
    expect(ask({ upcoming: [on("lunch", "2027-01-01")], milestones: [far] })).toEqual([]);
  });

  it("calls my own birthday mine", () => {
    expect(ask({ milestones: [birthday], meId: "ada" })[0].title).toBe("Your birthday");
  });

  it("never rounds a goal up to done, or past it", () => {
    const at = (amount: number) =>
      ask({ goals: [goal("g", { progress: [{ amount }] as Goal["progress"] })] })[0];
    expect(at(199)).toMatchObject({ percent: 99 });
    expect(at(260)).toMatchObject({ percent: 100 });
  });

  it("stays short enough to reach the end of", () => {
    const many = Array.from({ length: 9 }, (_, i) => on(`e${i}`, `2027-01-1${i}`));
    const goals = [goal("a"), goal("b"), goal("c"), goal("d", { done: true })];
    expect(ask({ upcoming: many, goals })).toHaveLength(7);
  });
});

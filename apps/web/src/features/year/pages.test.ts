import { describe, expect, it } from "vitest";

import type { YearBook, YearCounts } from "@/lib/api/types";
import { cardYear, daysLeft, lineSize, monthOf, numberRows, pulse, yearPages } from "./pages";

const none: YearCounts = {
  prayed: 0,
  prayer_weeks: 0,
  answered: 0,
  requests: 0,
  questions: 0,
  spot_on: 0,
  memories: 0,
  plans: 0,
  challenges: 0,
  notes: 0,
  journal: 0,
  goals: 0,
  days: 0,
};

const book = (over: Partial<YearBook> = {}): YearBook => ({
  year: 2026,
  years: [2026],
  from: "2026-01-01",
  to: "2026-12-31",
  over: false,
  counts: none,
  busiest: null,
  months: [],
  first: null,
  questions: [],
  answered: [],
  notes: [],
  journal: [],
  photos: [],
  ...over,
});

describe("yearPages", () => {
  it("is only a cover and a last page for a year with nothing to show", () => {
    expect(yearPages(book()).map((p) => p.kind)).toEqual(["cover", "end"]);
  });

  it("walks their lines from January to December, whatever kind they are", () => {
    const pages = yearPages(
      book({
        counts: { ...none, days: 40, notes: 2, questions: 1 },
        busiest: { month: "2026-08", days: 12 },
        questions: [
          {
            asked_on: "2026-10-09",
            question: "What are you looking forward to?",
            answers: [
              { author_id: "ada", text: "The trip." },
              { author_id: "ben", text: "An empty weekend." },
            ],
          },
        ],
        notes: [
          { id: "n2", from_id: "ben", date: "2026-11-20", text: "You carried the week." },
          { id: "n1", from_id: "ada", date: "2026-04-12", text: "Thank you for waiting up." },
        ],
        journal: [
          {
            id: "j1",
            author_id: "ben",
            date: "2026-04-13",
            tag: "Gratitude",
            text: "A slow morning.",
          },
        ],
        answered: [{ id: "a1", title: "The new job", note: "She got it.", on: "2026-05-02" }],
        photos: [
          { id: "p1", title: "The beach", date: "2026-07-04", url: "https://photos.example/p1" },
        ],
      }),
    );
    expect(pages.map((p) => p.id)).toEqual([
      "cover",
      "days",
      "n-n1",
      "j-j1",
      "a-a1",
      "q-2026-10-09",
      "n-n2",
      "photos",
      "numbers",
      "end",
    ]);
    // The ribbon follows: the fullest month on the days page, then each line's own.
    expect(pages.map((p) => p.month)).toEqual([null, 7, 3, 3, 4, 9, 10, null, null, null]);
  });

  it("gives every page an id of its own", () => {
    const pages = yearPages(
      book({
        counts: { ...none, days: 3, notes: 2 },
        notes: [
          { id: "x", from_id: "ada", date: "2026-02-01", text: "One." },
          { id: "y", from_id: "ada", date: "2026-02-01", text: "Two." },
        ],
      }),
    );
    expect(new Set(pages.map((p) => p.id)).size).toBe(pages.length);
    // Two lines of one day stay in the order they came.
    expect(pages.filter((p) => p.kind === "note").map((p) => p.id)).toEqual(["n-x", "n-y"]);
  });
});

describe("numberRows", () => {
  it("leaves out what did not happen and counts one as one", () => {
    const rows = numberRows({ ...none, questions: 1, prayed: 212, goals: 0, days: 90 });
    expect(rows.map((r) => `${r.value} ${r.label}`)).toEqual([
      "1 question answered together",
      "212 prayers prayed",
    ]);
  });
});

describe("pulse", () => {
  it("measures each month against the fullest", () => {
    const p = pulse({
      months: [
        { month: "2026-08", days: 20 },
        { month: "2026-01", days: 5 },
      ],
    });
    expect(p).toHaveLength(12);
    expect(p[7]).toBe(1);
    expect(p[0]).toBe(0.25);
    expect(p[5]).toBe(0);
  });

  it("is flat for a year with no days, not a division by nothing", () => {
    expect(pulse({ months: [] })).toEqual(Array.from({ length: 12 }, () => 0));
  });
});

describe("daysLeft", () => {
  it("counts the days after today to the year's end", () => {
    expect(daysLeft({ to: "2026-12-31", over: false }, "2026-12-30")).toBe(1);
    expect(daysLeft({ to: "2026-12-31", over: false }, "2026-12-26")).toBe(5);
  });

  it("is nothing on the last day and after it", () => {
    expect(daysLeft({ to: "2026-12-31", over: false }, "2026-12-31")).toBe(0);
    expect(daysLeft({ to: "2026-12-31", over: true }, "2027-01-02")).toBe(0);
  });
});

describe("cardYear", () => {
  it("shows the year in its last week and the two weeks after", () => {
    expect(cardYear("2026-12-25")).toBeNull();
    expect(cardYear("2026-12-26")).toBe(2026);
    expect(cardYear("2026-12-31")).toBe(2026);
    expect(cardYear("2027-01-01")).toBe(2026);
    expect(cardYear("2027-01-14")).toBe(2026);
    expect(cardYear("2027-01-15")).toBeNull();
    expect(cardYear("2027-06-09")).toBeNull();
  });
});

describe("lineSize and monthOf", () => {
  it("sets a short line large and a long one small", () => {
    expect(lineSize("Thank you for waiting up.")).toBe("lg");
    expect(lineSize("x".repeat(150))).toBe("md");
    expect(lineSize("x".repeat(400))).toBe("sm");
  });

  it("reads January as 0", () => {
    expect(monthOf("2026-01-09")).toBe(0);
    expect(monthOf("2026-12-31")).toBe(11);
  });
});

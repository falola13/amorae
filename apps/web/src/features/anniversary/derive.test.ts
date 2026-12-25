import { describe, expect, it } from "vitest";

import type { Anniversary, AnniversaryYear, Appreciation, Memory } from "@/lib/api/types";
import {
  daysTogether,
  letterFrame,
  letterYears,
  notesOfTheYear,
  ordinal,
  photosOfTheYear,
  whenLabel,
  yearTiles,
  yearsWord,
} from "./derive";

const year: AnniversaryYear = {
  from: "2025-10-25",
  to: "2026-10-25",
  prayed: 312,
  answered: 0,
  prayer_weeks: 40,
  memories: 1,
  events: 0,
  challenges: 2,
  notes: 0,
  journal: 0,
};

describe("yearsWord", () => {
  it("spells the small ones and counts the rest", () => {
    expect(yearsWord(1)).toBe("One year");
    expect(yearsWord(3)).toBe("Three years");
    expect(yearsWord(12)).toBe("12 years");
  });
});

describe("whenLabel", () => {
  it("says when", () => {
    expect(whenLabel(0)).toBe("today");
    expect(whenLabel(1)).toBe("tomorrow");
    expect(whenLabel(6)).toBe("in 6 days");
  });
});

describe("daysTogether", () => {
  it("counts the days since they started", () => {
    expect(daysTogether("2023-10-25", "2026-10-25")).toBe(1096);
    expect(daysTogether("2026-10-25", "2026-10-25")).toBe(0);
  });
});

describe("yearTiles", () => {
  it("leaves out what is zero and gets the singular right", () => {
    expect(yearTiles(year)).toEqual([
      { n: 312, label: "prayers prayed" },
      { n: 40, label: "weeks of prayer" },
      { n: 1, label: "memory kept" },
      { n: 2, label: "challenges finished" },
    ]);
  });
});

describe("notesOfTheYear", () => {
  const note = (date: string): Appreciation => ({ id: date, from_id: "a", date, text: date });
  it("keeps to the year and spreads across it", () => {
    const notes = [
      "2025-10-24",
      "2025-11-01",
      "2026-01-01",
      "2026-03-01",
      "2026-05-01",
      "2026-07-01",
      "2026-10-25",
    ].map(note);
    const got = notesOfTheYear(notes, year, 3).map((n) => n.date);
    expect(got).toEqual(["2025-11-01", "2026-03-01", "2026-07-01"]);
  });
});

describe("photosOfTheYear", () => {
  it("only memories with a photo", () => {
    const m = (date: string, photo: boolean): Memory => ({
      id: date,
      title: date,
      date,
      has_photo: photo,
      photo_url: photo ? "https://example.com/p.jpg" : undefined,
    });
    expect(
      photosOfTheYear([m("2026-01-01", true), m("2026-02-01", false)], year).map((x) => x.id),
    ).toEqual(["2026-01-01"]);
  });
});

describe("ordinal", () => {
  it("gets the awkward ones right", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "112th",
    ]);
  });
});

describe("letterYears", () => {
  const letter = (opens_on: string) => ({
    id: opens_on,
    author_id: "a",
    opens_on,
    text: "x",
    updated_at: "",
  });

  it("is empty when there is no anniversary", () => {
    expect(letterYears(undefined).size).toBe(0);
  });

  it("collects past letters and this year's, by the year they open on", () => {
    const a = {
      mine: letter("2026-03-04"),
      theirs: null,
      past: [letter("2025-03-04"), letter("2025-03-04"), letter("2024-03-04")],
    } as unknown as Anniversary;
    expect([...letterYears(a)].sort()).toEqual([2024, 2025, 2026]);
  });
});

describe("letterFrame", () => {
  it("adds both when the letter has neither", () => {
    expect(letterFrame("Thank you for this year.", "Ben", "Ada")).toEqual({
      greet: true,
      signOff: true,
    });
  });
  it("leaves out its own greeting and sign-off when the letter has them", () => {
    const text = "Happy birthday, Ada.\n\nAnother good year.\n\nAll my love,\nBen";
    expect(letterFrame(text, "Ben", "Ada")).toEqual({ greet: false, signOff: false });
  });
  it("treats a 'Dear' opening as a greeting even without the name", () => {
    expect(letterFrame("Dearest,\nhere we are.", "Ben", "Ada").greet).toBe(false);
  });
  it("does not match a name inside another word", () => {
    expect(letterFrame("Benefits of us", "Ben", "Ada").signOff).toBe(true);
  });
});

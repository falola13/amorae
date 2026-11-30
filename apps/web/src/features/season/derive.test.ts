import { describe, expect, it } from "vitest";

import { adventSunday, seasonCount, seasonName, seasonOn } from "./derive";
import { allReadings, readingFor } from "./readings";

describe("adventSunday", () => {
  it("is the fourth Sunday before Christmas", () => {
    expect(adventSunday(2026)).toEqual({ month: 11, day: 29 }); // Christmas on a Friday
    expect(adventSunday(2025)).toEqual({ month: 11, day: 30 }); // Thursday
    expect(adventSunday(2023)).toEqual({ month: 12, day: 3 }); // Monday: the shortest Advent
    expect(adventSunday(2022)).toEqual({ month: 11, day: 27 }); // Sunday: the longest
  });
});

describe("seasonOn", () => {
  it("has no season before Advent or after Epiphany", () => {
    expect(seasonOn("2026-11-28")).toBeNull();
    expect(seasonOn("2027-01-07")).toBeNull();
    expect(seasonOn("2026-07-14")).toBeNull();
  });

  it("counts Advent from its first Sunday to Christmas Eve", () => {
    expect(seasonOn("2026-11-29")).toEqual({
      kind: "advent",
      day: 1,
      week: 1,
      length: 26,
      daysToChristmas: 26,
    });
    expect(seasonOn("2026-12-06")).toMatchObject({ day: 8, week: 2 });
    expect(seasonOn("2026-12-24")).toMatchObject({ day: 26, week: 4, daysToChristmas: 1 });
  });

  it("runs Christmastide over the new year to Epiphany", () => {
    expect(seasonOn("2026-12-25")).toEqual({ kind: "christmastide", day: 1 });
    expect(seasonOn("2026-12-31")).toEqual({ kind: "christmastide", day: 7 });
    expect(seasonOn("2027-01-01")).toEqual({ kind: "christmastide", day: 8 });
    expect(seasonOn("2027-01-06")).toEqual({ kind: "christmastide", day: 13 });
  });

  it("ignores a date it can't read", () => {
    expect(seasonOn("")).toBeNull();
  });
});

describe("names", () => {
  it("names the day and counts down", () => {
    expect(seasonName(seasonOn("2026-11-30")!)).toBe("The first week of Advent");
    expect(seasonName(seasonOn("2026-12-21")!)).toBe("The fourth week of Advent");
    expect(seasonCount(seasonOn("2026-11-30")!)).toBe("25 days to Christmas");
    expect(seasonCount(seasonOn("2026-12-24")!)).toBe("Christmas is tomorrow");
    expect(seasonName(seasonOn("2026-12-25")!)).toBe("Christmas Day");
    expect(seasonName(seasonOn("2027-01-01")!)).toBe("New Year’s Day");
    expect(seasonCount(seasonOn("2027-01-05")!)).toBe("The twelfth day of Christmas");
    expect(seasonName(seasonOn("2027-01-06")!)).toBe("Epiphany");
  });
});

describe("readingFor", () => {
  const days = (from: string, to: string) => {
    const out: string[] = [];
    const d = new Date(`${from}T12:00:00Z`);
    const end = new Date(`${to}T12:00:00Z`);
    while (d <= end) {
      out.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
  };

  // The shortest and the longest Advent, so both ends of the list are reached.
  it.each([
    ["2023-12-03", "2024-01-06"],
    ["2022-11-27", "2023-01-06"],
    ["2026-11-29", "2027-01-06"],
  ])("has a reading for every day from %s to %s", (from, to) => {
    for (const day of days(from, to)) {
      const s = seasonOn(day);
      expect(s, day).not.toBeNull();
      const r = readingFor(s!);
      expect(r?.passage, day).toBeTruthy();
      expect(r?.prayer, day).toBeTruthy();
    }
  });

  it("always reads Luke 2:1–7 on Christmas Eve, and Luke 2:8–20 on Christmas Day", () => {
    for (const y of [2022, 2023, 2026]) {
      expect(readingFor(seasonOn(`${y}-12-24`)!).passage).toBe("Luke 2:1–7");
      expect(readingFor(seasonOn(`${y}-12-25`)!).passage).toBe("Luke 2:8–20");
    }
  });

  it("never reads the same passage twice in a season", () => {
    const passages = allReadings.map((r) => r.passage);
    expect(new Set(passages).size).toBe(passages.length);
  });
});

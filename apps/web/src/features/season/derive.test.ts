import { describe, expect, it } from "vitest";

import { adventSunday, easterSunday, seasonCount, seasonName, seasonOn } from "./derive";
import { allReadings, allSpecialReadings, readingFor } from "./readings";

describe("adventSunday", () => {
  it("is the fourth Sunday before Christmas", () => {
    expect(adventSunday(2026)).toEqual({ month: 11, day: 29 }); // Christmas on a Friday
    expect(adventSunday(2025)).toEqual({ month: 11, day: 30 }); // Thursday
    expect(adventSunday(2023)).toEqual({ month: 12, day: 3 }); // Monday: the shortest Advent
    expect(adventSunday(2022)).toEqual({ month: 11, day: 27 }); // Sunday: the longest
  });
});

describe("easterSunday", () => {
  it.each([
    [2024, 3, 31],
    [2025, 4, 20],
    [2026, 4, 5],
    [2027, 3, 28],
    [2038, 4, 25],
    [2285, 3, 22],
  ])("%i is on %i/%i", (year, month, day) => {
    expect(easterSunday(year)).toEqual({ month, day });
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

  it("runs Valentine’s week from 8 to 14 February", () => {
    expect(seasonOn("2026-02-07")).toBeNull();
    expect(seasonOn("2026-02-08")).toEqual({ kind: "valentine", daysToFourteenth: 6 });
    expect(seasonOn("2026-02-14")).toEqual({ kind: "valentine", daysToFourteenth: 0 });
    expect(seasonOn("2026-02-15")).toBeNull();
  });

  it("runs Holy Week from Palm Sunday to Holy Saturday (Easter 2026: 5 April)", () => {
    expect(seasonOn("2026-03-28")).toBeNull();
    expect(seasonOn("2026-03-29")).toEqual({ kind: "holyweek", day: 1, daysToEaster: 7 });
    expect(seasonOn("2026-04-03")).toEqual({ kind: "holyweek", day: 6, daysToEaster: 2 });
    expect(seasonOn("2026-04-04")).toEqual({ kind: "holyweek", day: 7, daysToEaster: 1 });
  });

  it("runs Easter from Easter Day through the following Sunday", () => {
    expect(seasonOn("2026-04-05")).toEqual({ kind: "easter", day: 1 });
    expect(seasonOn("2026-04-12")).toEqual({ kind: "easter", day: 8 });
    expect(seasonOn("2026-04-13")).toBeNull();
  });

  it("crosses a month end in Holy Week", () => {
    // Easter 2027 is 28 March; Palm Sunday 21 March.
    expect(seasonOn("2027-03-21")).toMatchObject({ kind: "holyweek", day: 1 });
    // Easter 2038 is 25 April; its octave ends 2 May.
    expect(seasonOn("2038-05-02")).toEqual({ kind: "easter", day: 8 });
    expect(seasonOn("2038-05-03")).toBeNull();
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

describe("names of the other seasons", () => {
  it("names Valentine’s week and the fourteenth", () => {
    expect(seasonName(seasonOn("2026-02-10")!)).toBe("Valentine’s week");
    expect(seasonName(seasonOn("2026-02-14")!)).toBe("Valentine’s Day");
    expect(seasonCount(seasonOn("2026-02-14")!)).toBe("Today");
    expect(seasonCount(seasonOn("2026-02-13")!)).toBe("Tomorrow is the fourteenth");
    expect(seasonCount(seasonOn("2026-02-10")!)).toBe("4 days to the fourteenth");
  });

  it("names the days of Holy Week", () => {
    expect(seasonName(seasonOn("2026-03-29")!)).toBe("Palm Sunday");
    expect(seasonName(seasonOn("2026-03-31")!)).toBe("Holy Week");
    expect(seasonName(seasonOn("2026-04-02")!)).toBe("Maundy Thursday");
    expect(seasonName(seasonOn("2026-04-03")!)).toBe("Good Friday");
    expect(seasonName(seasonOn("2026-04-04")!)).toBe("Holy Saturday");
    expect(seasonCount(seasonOn("2026-03-29")!)).toBe("7 days to Easter");
    expect(seasonCount(seasonOn("2026-04-04")!)).toBe("Easter is tomorrow");
  });

  it("names Easter and its octave", () => {
    expect(seasonName(seasonOn("2026-04-05")!)).toBe("Easter Day");
    expect(seasonCount(seasonOn("2026-04-05")!)).toBe("He is risen");
    expect(seasonName(seasonOn("2026-04-07")!)).toBe("Easter week");
    expect(seasonCount(seasonOn("2026-04-07")!)).toBe("The third day of Easter");
    expect(seasonName(seasonOn("2026-04-12")!)).toBe("The Sunday after Easter");
    expect(seasonCount(seasonOn("2026-04-12")!)).toBe("The eighth day of Easter");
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

  it("has a reading for every day of the other seasons, in order", () => {
    for (const day of days("2026-02-08", "2026-02-14")) {
      expect(readingFor(seasonOn(day)!).passage, day).toBeTruthy();
    }
    expect(readingFor(seasonOn("2026-02-08")!).passage).toBe("Song of Songs 8:6–7");
    expect(readingFor(seasonOn("2026-02-14")!).passage).toBe("John 15:9–13");
    for (const day of days("2026-03-29", "2026-04-12")) {
      const r = readingFor(seasonOn(day)!);
      expect(r.passage, day).toBeTruthy();
      expect(r.prayer, day).toBeTruthy();
    }
    expect(readingFor(seasonOn("2026-04-03")!).passage).toBe("John 19:16–30");
    expect(readingFor(seasonOn("2026-04-05")!).passage).toBe("John 20:1–18");
    expect(readingFor(seasonOn("2026-04-12")!).passage).toBe("John 20:19–31");
  });

  it("never repeats a passage within the other seasons", () => {
    for (const list of Object.values(allSpecialReadings)) {
      const passages = list.map((r) => r.passage);
      expect(new Set(passages).size).toBe(passages.length);
    }
  });

  it("never reads the same passage twice in a season", () => {
    const passages = allReadings.map((r) => r.passage);
    expect(new Set(passages).size).toBe(passages.length);
  });
});

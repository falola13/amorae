import { describe, expect, it } from "vitest";

import type { AnniversaryLetter, NewYear } from "@/lib/api/types";
import {
  hasLetters,
  inLetterSeason,
  letterCard,
  minutesToMidnight,
  newYearNight,
  opensWhen,
  waitWords,
} from "./derive";

const letter = (id: string, opensOn = "2027-01-01"): AnniversaryLetter => ({
  id,
  author_id: id,
  opens_on: opensOn,
  text: "words",
  updated_at: "2026-12-30T19:00:00Z",
});

const view = (over: Partial<NewYear> = {}, daysUntil = 2): NewYear => ({
  season: { year: 2027, opens_on: "2027-01-01", until: "2027-01-14", days_until: daysUntil },
  mine: null,
  theirs: null,
  theirs_sealed: false,
  past: [],
  ...over,
});

describe("New Year's Eve and New Year's Day", () => {
  it("knows the two days, and which year is being welcomed", () => {
    expect(newYearNight("2026-12-30")).toBeNull();
    expect(newYearNight("2026-12-31")).toEqual({ kind: "eve", year: 2027 });
    expect(newYearNight("2027-01-01")).toEqual({ kind: "day", year: 2027 });
    expect(newYearNight("2027-01-02")).toBeNull();
  });

  it("counts the night down in words, to the last minute", () => {
    expect(waitWords(minutesToMidnight("18:48"))).toBe("5 hours 12 minutes");
    expect(waitWords(minutesToMidnight("23:00"))).toBe("1 hour");
    expect(waitWords(minutesToMidnight("22:59"))).toBe("1 hour 1 minute");
    expect(waitWords(minutesToMidnight("23:18"))).toBe("42 minutes");
    expect(waitWords(minutesToMidnight("23:59"))).toBe("1 minute");
    expect(waitWords(minutesToMidnight("00:00"))).toBe("24 hours");
  });
});

describe("inLetterSeason", () => {
  it("runs from 26 December to 14 January", () => {
    expect(inLetterSeason("2026-12-25")).toBe(false);
    expect(inLetterSeason("2026-12-26")).toBe(true);
    expect(inLetterSeason("2026-12-31")).toBe(true);
    expect(inLetterSeason("2027-01-01")).toBe(true);
    expect(inLetterSeason("2027-01-14")).toBe(true);
    expect(inLetterSeason("2027-01-15")).toBe(false);
    expect(inLetterSeason("2027-06-09")).toBe(false);
  });
});

describe("opensWhen", () => {
  it("says tomorrow the day before, and the day otherwise", () => {
    expect(opensWhen({ opens_on: "2027-01-01", days_until: 1 })).toBe("tomorrow");
    expect(opensWhen({ opens_on: "2027-01-01", days_until: 2 })).toBe("Friday 1 January");
  });
});

describe("letterCard", () => {
  it("says nothing without a season or before the answer arrives", () => {
    expect(letterCard(undefined, "Ben", false)).toBeNull();
    expect(letterCard(view({ season: null }), "Ben", false)).toBeNull();
  });

  it("before the day, asks for a letter and leads straight to writing it", () => {
    const card = letterCard(view(), "Ben", false);
    expect(card).toMatchObject({
      icon: "pencil",
      title: "Write Ben a letter for 2027",
      sub: "It stays sealed until Friday 1 January.",
      write: true,
    });
  });

  it("before the day, says theirs is waiting without a word of it", () => {
    const card = letterCard(view({ theirs_sealed: true }, 1), "Ben", false);
    expect(card?.sub).toBe("Ben has written yours. Both open tomorrow.");
    expect(card?.write).toBe(true);
  });

  it("before the day, once mine is written, says it is sealed", () => {
    expect(letterCard(view({ mine: letter("a") }), "Ben", false)).toMatchObject({
      title: "Your letter for 2027",
      sub: "Sealed until Friday 1 January. Ben hasn’t written one yet.",
      write: false,
    });
    expect(
      letterCard(view({ mine: letter("a"), theirs_sealed: true }), "Ben", false),
    ).toMatchObject({
      title: "Two letters for 2027",
      sub: "Sealed until Friday 1 January.",
    });
  });

  it("on the day, says theirs is open until it has been read here", () => {
    const n = view({ mine: letter("a"), theirs: letter("b") }, 0);
    expect(letterCard(n, "Ben", false)).toMatchObject({
      title: "Ben’s letter for 2027 is open",
      sub: "Ben can read yours too.",
      write: false,
    });
    expect(letterCard(n, "Ben", true)).toMatchObject({
      title: "Your letters for 2027",
      sub: "Yours to read whenever you like.",
    });
  });

  it("on the day, reminds the one who has not written that they still can", () => {
    expect(letterCard(view({ theirs: letter("b") }, 0), "Ben", false)?.sub).toBe(
      "You can still write Ben one.",
    );
    expect(letterCard(view({ theirs: letter("b") }, 0), "Ben", true)).toMatchObject({
      title: "Ben’s letter for 2027",
      sub: "You can still write Ben one.",
    });
    expect(letterCard(view({}, 0), "Ben", false)).toMatchObject({
      title: "Write Ben a letter for 2027",
      sub: "They can read it as soon as you keep it.",
      write: true,
    });
    expect(letterCard(view({ mine: letter("a") }, 0), "Ben", false)).toMatchObject({
      title: "Your letter for 2027",
      sub: "Ben can read it now.",
    });
  });
});

describe("hasLetters", () => {
  it("is true in a season or once any are kept", () => {
    expect(hasLetters(undefined)).toBe(false);
    expect(hasLetters(view({ season: null }))).toBe(false);
    expect(hasLetters(view())).toBe(true);
    expect(hasLetters(view({ season: null, past: [letter("a")] }))).toBe(true);
  });
});

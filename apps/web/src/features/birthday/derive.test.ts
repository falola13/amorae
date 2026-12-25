import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BirthdayDay, BirthdayLetter } from "@/lib/api/types";
import { parseReference } from "@/lib/scripture/parse";
import { BLESSINGS, blessingFor } from "./blessings";
import {
  ageWords,
  birthdayToday,
  letterCard,
  markOpeningSeen,
  openingSeen,
  previewOf,
} from "./derive";

const letter: BirthdayLetter = {
  id: "l1",
  author_id: "ben",
  recipient_id: "ada",
  opens_on: "2031-03-14",
  text: "Ada, another year of you.",
  updated_at: "2031-03-04T20:00:00Z",
};

const day = (over: Partial<BirthdayDay> = {}): BirthdayDay => ({
  person_id: "ada",
  first_name: "Ada",
  on: "2031-03-14",
  days_until: 5,
  turning: 30,
  writable: true,
  writable_from: "2031-02-28",
  letter: null,
  letter_sealed: false,
  past: [],
  year: null,
  ...over,
});

describe("birthdayToday", () => {
  it("is nobody's on an ordinary day, or with nothing loaded", () => {
    expect(birthdayToday(undefined)).toBeNull();
    expect(birthdayToday({ mine: day(), partner: null })).toBeNull();
  });

  it("names whose day it is", () => {
    expect(birthdayToday({ mine: day({ days_until: 0 }), partner: day() })).toBe("mine");
    expect(birthdayToday({ mine: null, partner: day({ days_until: 0 }) })).toBe("partner");
  });

  it("puts mine first when both fall on the same day", () => {
    expect(birthdayToday({ mine: day({ days_until: 0 }), partner: day({ days_until: 0 }) })).toBe(
      "mine",
    );
  });
});

describe("letterCard", () => {
  it("invites a letter in the writing window", () => {
    expect(letterCard(day())).toEqual({
      title: "Ada’s birthday is in 5 days",
      sub: "Write a letter that opens on the day",
    });
  });

  it("says when a written letter opens, and that it can still change", () => {
    // 2031-03-14 is a Friday.
    expect(letterCard(day({ letter }))?.sub).toBe(
      "Your letter is sealed until Friday · tap to change it",
    );
    expect(letterCard(day({ letter, days_until: 1 }))?.title).toBe("Ada’s birthday is tomorrow");
    expect(letterCard(day({ letter, days_until: 1 }))?.sub).toMatch(
      /^Your letter is sealed until tomorrow/,
    );
  });

  it("shows nothing before the window, on the day, or without a partner", () => {
    expect(letterCard(day({ days_until: 40, writable: false }))).toBeNull();
    expect(letterCard(day({ days_until: 0, writable: false, letter }))).toBeNull();
    expect(letterCard(null)).toBeNull();
    expect(letterCard(undefined)).toBeNull();
  });
});

describe("previewOf", () => {
  it("shows the writer the morning: today, their letter open, nothing sealed", () => {
    const p = previewOf(day({ letter, letter_sealed: true }));
    expect(p.days_until).toBe(0);
    expect(p.letter).toBe(letter);
    expect(p.letter_sealed).toBe(false);
    expect(p.writable).toBe(false);
    expect(p.year).toBeNull();
  });
});

describe("ageWords", () => {
  it("sets an age in words", () => {
    expect(ageWords(1)).toBe("One");
    expect(ageWords(13)).toBe("Thirteen");
    expect(ageWords(30)).toBe("Thirty");
    expect(ageWords(31)).toBe("Thirty-one");
    expect(ageWords(99)).toBe("Ninety-nine");
  });

  it("falls back to the figure where words would be odd", () => {
    expect(ageWords(0)).toBe("0");
    expect(ageWords(100)).toBe("100");
    expect(ageWords(2.5)).toBe("2.5");
  });
});

describe("the opening, once per device", () => {
  // The unit environment has no DOM, so a small stand-in for the one thing used.
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is remembered per person and per birthday", () => {
    expect(openingSeen("ada", "2031-03-14")).toBe(false);
    markOpeningSeen("ada", "2031-03-14");
    expect(openingSeen("ada", "2031-03-14")).toBe(true);
    expect(openingSeen("ada", "2032-03-14")).toBe(false);
    expect(openingSeen("ben", "2031-03-14")).toBe(false);
  });
});

describe("blessingFor", () => {
  it("is the same all day and changes with the year", () => {
    expect(blessingFor("2031-03-14")).toBe(blessingFor("2031-11-02"));
    expect(blessingFor("2031-03-14")).not.toBe(blessingFor("2032-03-14"));
  });

  it("goes through every blessing before repeating", () => {
    const years = BLESSINGS.map((_, i) => blessingFor(`${2030 + i}-06-01`));
    expect(new Set(years).size).toBe(BLESSINGS.length);
  });

  it("only uses references the lookup understands, and prays in the person's name", () => {
    for (const b of BLESSINGS) {
      expect(parseReference(b.lookup)).not.toBeNull();
      expect(b.prayer("Ada").join(" ")).toContain("Ada");
    }
  });
});

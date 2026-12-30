import { describe, expect, it } from "vitest";

import type {
  BirthdayDay,
  BirthdaySurprises,
  KeptBirthday,
  SealedSurprise,
  SurpriseItem,
  SurprisePlan,
  SurprisesReceived,
} from "@/lib/api/types";
import {
  anotherNoteLine,
  canAddReasons,
  clockLabel,
  dayTimeline,
  evening,
  firstLine,
  giftLine,
  justHad,
  keptDay,
  keptReceived,
  localParts,
  momentsInOrder,
  momentTimeOk,
  nextMoment,
  nextRefetchIn,
  noteForHome,
  noteOn,
  noteRows,
  openedNotes,
  PHOTOS_MAX,
  planCard,
  planSummary,
  previewReceived,
  PRINT_LEAVE,
  PRINT_LINGER,
  PRINT_SPREAD,
  printTime,
  printsTime,
  reasonCount,
  scoreFor,
  spreadPlaces,
  surpriseStatus,
  untilLabel,
} from "./derive";

// Ben plans Ada's birthday week. Ada's birthday is Friday 14 March 2031; the
// couple keeps Lagos time (UTC+1, no daylight saving), so a note's 07:00 is
// 06:00Z.
const TZ = "Africa/Lagos";
const at = (s: string) => new Date(s);

const item = (over: Partial<SurpriseItem> = {}): SurpriseItem => ({
  id: "s1",
  kind: "note",
  birthday: "2031-03-14",
  opens_at: "2031-03-10T06:00:00Z",
  text: "Good morning, Ada.",
  opened_at: null,
  updated_at: "2031-03-01T20:00:00Z",
  ...over,
});

const plan = (over: Partial<SurprisePlan> = {}): SurprisePlan => ({
  birthday: "2031-03-14",
  first_name: "Ada",
  turning: 30,
  writable: true,
  note_dates: [],
  notes: [],
  moments: [],
  reasons: [],
  ...over,
});

const received = (over: Partial<SurprisesReceived> = {}): SurprisesReceived => ({
  birthday: "2031-03-14",
  days_until: 4,
  opened: [],
  upcoming: [],
  ...over,
});

const sealed = (over: Partial<SealedSurprise> = {}): SealedSurprise => ({
  id: "x1",
  kind: "note",
  opens_at: "2031-03-11T06:00:00Z",
  ...over,
});

describe("localParts and clockLabel", () => {
  it("reads an instant on the couple's clock, not the phone's", () => {
    expect(localParts("2031-03-10T06:00:00Z", TZ)).toEqual({ date: "2031-03-10", clock: "07:00" });
    expect(localParts("2031-03-13T23:30:00Z", TZ)).toEqual({ date: "2031-03-14", clock: "00:30" });
    expect(clockLabel("2031-03-14T18:00:00Z", TZ)).toBe("7:00 pm");
  });

  it("falls back to the phone's zone for one it doesn't know", () => {
    expect(localParts("2031-03-10T06:00:00Z", "Not/AZone").date).toMatch(/^2031-03-1[01]$/);
  });
});

describe("surpriseStatus", () => {
  it("is sealed until it opens", () => {
    expect(surpriseStatus(item(), TZ, at("2031-03-10T05:59:00Z"))).toBe("Sealed");
  });

  it("is opened but unread between opening and reading", () => {
    expect(surpriseStatus(item(), TZ, at("2031-03-10T06:00:00Z"))).toBe("Opened, not read yet");
  });

  it("says when it was read, with the weekday only if it was another day", () => {
    const now = at("2031-03-12T12:00:00Z");
    expect(surpriseStatus(item({ opened_at: "2031-03-10T06:12:00Z" }), TZ, now)).toBe(
      "Opened 7:12 am",
    );
    expect(surpriseStatus(item({ opened_at: "2031-03-11T19:05:00Z" }), TZ, now)).toBe(
      "Opened Tuesday 8:05 pm",
    );
  });
});

describe("noteRows", () => {
  it("lists the free mornings and the written ones, in order, and drops gone-by empty ones", () => {
    const p = plan({
      note_dates: ["2031-03-12", "2031-03-13"],
      notes: [
        item({ id: "n10", opens_at: "2031-03-10T06:00:00Z", opened_at: "2031-03-10T06:20:00Z" }),
        item({ id: "n11", opens_at: "2031-03-11T06:00:00Z" }),
      ],
    });
    const rows = noteRows(p, TZ, at("2031-03-10T09:00:00Z"));
    expect(rows.map((r) => r.on)).toEqual(["2031-03-10", "2031-03-11", "2031-03-12", "2031-03-13"]);
    expect(rows.map((r) => r.editable)).toEqual([false, true, true, true]);
    expect(rows.map((r) => r.status)).toEqual(["Opened 7:20 am", "Sealed", null, null]);
  });

  it("offers every morning of the week when it is all still ahead", () => {
    const dates = ["07", "08", "09", "10", "11", "12", "13"].map((d) => `2031-03-${d}`);
    const rows = noteRows(plan({ note_dates: dates }), TZ, at("2031-03-01T12:00:00Z"));
    expect(rows).toHaveLength(7);
    expect(rows[0].on).toBe("2031-03-07");
    expect(rows.every((r) => r.editable && r.note === null)).toBe(true);
  });

  it("lets nothing be written when the plan is closed", () => {
    const rows = noteRows(
      plan({ writable: false, note_dates: ["2031-03-13"], notes: [item()] }),
      TZ,
      at("2031-03-01T12:00:00Z"),
    );
    expect(rows.every((r) => !r.editable)).toBe(true);
  });
});

describe("momentsInOrder", () => {
  it("orders the day's moments by time", () => {
    const p = plan({
      moments: [
        item({ id: "evening", kind: "moment", opens_at: "2031-03-14T18:30:00Z" }),
        item({ id: "morning", kind: "moment", opens_at: "2031-03-14T07:00:00Z" }),
      ],
    });
    expect(momentsInOrder(p).map((m) => m.id)).toEqual(["morning", "evening"]);
  });
});

describe("reasonCount", () => {
  it("counts toward one for every year", () => {
    expect(reasonCount(12, 30)).toEqual({
      count: "12 of 30",
      sub: "One for every year, if you like.",
    });
    expect(reasonCount(30, 30)).toEqual({ count: "30 of 30", sub: "One for every year." });
    expect(reasonCount(31, 30).count).toBe("31 reasons");
  });

  it("just counts without an age", () => {
    expect(reasonCount(1, null).count).toBe("1 reason");
    expect(reasonCount(4, null).count).toBe("4 reasons");
  });
});

describe("canAddReasons", () => {
  it("closes once the birthday has begun, when every reason opens", () => {
    expect(canAddReasons(plan(), "2031-03-13")).toBe(true);
    expect(canAddReasons(plan(), "2031-03-14")).toBe(false);
    expect(canAddReasons(plan({ writable: false }), "2031-03-13")).toBe(false);
  });
});

describe("planSummary and planCard", () => {
  it("summarises what is planned, leaving out the kinds with none", () => {
    expect(
      planSummary(plan({ notes: [item(), item()], reasons: [item({ kind: "reason" })] })),
    ).toBe("2 notes, 1 reason");
    expect(planSummary(plan())).toBe("Notes for each morning, moments on the day, reasons");
  });

  it("invites planning before the day only", () => {
    expect(planCard(plan(), "2031-03-05")?.title).toBe("Plan Ada’s birthday week");
    expect(planCard(plan(), "2031-03-14")).toBeNull();
    expect(planCard(plan({ writable: false }), "2031-03-05")).toBeNull();
    expect(planCard(null, "2031-03-05")).toBeNull();
  });
});

describe("noteForHome", () => {
  const n9 = item({
    id: "n9",
    opens_at: "2031-03-09T06:00:00Z",
    opened_at: "2031-03-09T07:00:00Z",
  });
  const n10 = item({ id: "n10", opens_at: "2031-03-10T06:00:00Z" });

  it("shows this morning's note", () => {
    const r = received({ opened: [n10, n9] });
    expect(noteForHome(r, TZ, at("2031-03-10T08:00:00Z"))?.id).toBe("n10");
  });

  it("falls back to the latest note still unread", () => {
    const r = received({ opened: [n9, n10] });
    expect(noteForHome(r, TZ, at("2031-03-11T05:00:00Z"))?.id).toBe("n10");
  });

  it("shows nothing when every earlier note is read and none opened today", () => {
    const r = received({ opened: [n9] });
    expect(noteForHome(r, TZ, at("2031-03-10T05:00:00Z"))).toBeNull();
  });

  it("shows nothing on the day, or before anything has opened", () => {
    const day = received({ days_until: 0, opened: [n10] });
    expect(noteForHome(day, TZ, at("2031-03-14T08:00:00Z"))).toBeNull();
    expect(noteForHome(received(), TZ, at("2031-03-10T08:00:00Z"))).toBeNull();
    expect(noteForHome(null, TZ, at("2031-03-10T08:00:00Z"))).toBeNull();
  });
});

describe("anotherNoteLine", () => {
  const now = at("2031-03-10T08:00:00Z");

  it("says tomorrow when the next note opens tomorrow", () => {
    expect(anotherNoteLine(received({ upcoming: [sealed()] }), TZ, now)).toBe(
      "Another opens tomorrow morning.",
    );
  });

  it("names the morning when it is further off", () => {
    const r = received({ upcoming: [sealed({ opens_at: "2031-03-13T06:00:00Z" })] });
    expect(anotherNoteLine(r, TZ, now)).toBe("Another opens Thursday morning.");
  });

  it("says nothing when no more notes are coming", () => {
    const r = received({ upcoming: [sealed({ kind: "moment" })] });
    expect(anotherNoteLine(r, TZ, now)).toBeNull();
  });
});

describe("firstLine", () => {
  it("keeps a short first line whole", () => {
    expect(firstLine("Good morning, Ada.\nThe rest is for later.")).toBe("Good morning, Ada.");
  });

  it("cuts a long one at a word", () => {
    const long =
      "Ada, I keep thinking about the morning we walked to the river and you laughed at the geese";
    const cut = firstLine(long, 40);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(41);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
  });
});

describe("openedNotes", () => {
  it("is the notes only, oldest first", () => {
    const r = received({
      opened: [
        item({ id: "b", opens_at: "2031-03-11T06:00:00Z" }),
        item({ id: "a", opens_at: "2031-03-10T06:00:00Z" }),
        item({ id: "r", kind: "reason" }),
      ],
    });
    expect(openedNotes(r).map((n) => n.id)).toEqual(["a", "b"]);
    expect(openedNotes(null)).toEqual([]);
  });
});

describe("dayTimeline and nextMoment", () => {
  const r = received({
    days_until: 0,
    opened: [
      item({ id: "breakfast", kind: "moment", opens_at: "2031-03-14T07:00:00Z" }),
      item({ id: "note", kind: "note", opens_at: "2031-03-13T06:00:00Z" }),
    ],
    upcoming: [
      sealed({ id: "dinner", kind: "moment", opens_at: "2031-03-14T18:30:00Z" }),
      sealed({ id: "lunch", kind: "moment", opens_at: "2031-03-14T12:00:00Z" }),
    ],
  });

  it("sets the day's moments in order, opened and sealed together", () => {
    expect(dayTimeline(r).map((e) => [e.id, e.open])).toEqual([
      ["breakfast", true],
      ["lunch", false],
      ["dinner", false],
    ]);
  });

  it("names the next moment still to open, on the day only", () => {
    expect(nextMoment(r, at("2031-03-14T09:00:00Z"))?.id).toBe("lunch");
    expect(nextMoment(r, at("2031-03-14T13:00:00Z"))?.id).toBe("dinner");
    expect(nextMoment(r, at("2031-03-14T20:00:00Z"))).toBeNull();
    expect(nextMoment({ ...r, days_until: 2 }, at("2031-03-14T09:00:00Z"))).toBeNull();
  });
});

describe("nextRefetchIn", () => {
  const now = at("2031-03-14T17:00:00Z").getTime();
  const data = (over: Partial<BirthdaySurprises> = {}): BirthdaySurprises => ({
    for_partner: null,
    for_me: null,
    ...over,
  });

  it("asks again just after the next seal breaks", () => {
    const d = data({
      for_me: received({
        days_until: 0,
        upcoming: [sealed({ kind: "moment", opens_at: "2031-03-14T18:00:00Z" })],
      }),
    });
    expect(nextRefetchIn(d, now)).toBe(60 * 60 * 1000 + 1500);
  });

  it("counts the writer's sealed surprises too, and ignores the ones already open", () => {
    const d = data({
      for_partner: plan({
        moments: [
          item({ kind: "moment", opens_at: "2031-03-14T07:00:00Z" }),
          item({ kind: "moment", opens_at: "2031-03-14T17:10:00Z" }),
        ],
      }),
    });
    expect(nextRefetchIn(d, now)).toBe(10 * 60 * 1000 + 1500);
  });

  it("waits at most six hours, and not at all with nothing sealed in view", () => {
    const far = data({
      for_me: received({ upcoming: [sealed({ opens_at: "2031-03-20T06:00:00Z" })] }),
    });
    expect(nextRefetchIn(far, now)).toBe(6 * 60 * 60 * 1000);
    expect(nextRefetchIn(data(), now)).toBe(false);
    expect(nextRefetchIn(undefined, now)).toBe(false);
  });
});

describe("momentTimeOk", () => {
  it("holds the hours a push may arrive", () => {
    expect(momentTimeOk("07:00")).toBe(true);
    expect(momentTimeOk("19:30")).toBe(true);
    expect(momentTimeOk("22:55")).toBe(true);
    expect(momentTimeOk("06:59")).toBe(false);
    expect(momentTimeOk("23:00")).toBe(false);
    expect(momentTimeOk("")).toBe(false);
  });
});

describe("the reveal", () => {
  it("counts what is waiting without saying what it is", () => {
    const r = received({
      days_until: 0,
      opened: [
        item({ id: "m1", kind: "moment", text: "Look in the drawer." }),
        item({ id: "r1", kind: "reason", text: "Your laugh." }),
        item({ id: "r2", kind: "reason", text: "Your patience." }),
      ],
      upcoming: [{ id: "m2", kind: "moment", opens_at: "2031-03-14T18:00:00Z" }],
    });
    expect(giftLine("Ben", true, r)).toBe(
      "From Ben: a letter, 2 surprises and 2 reasons you are loved.",
    );
    expect(giftLine("Ben", true, null)).toBe("From Ben: a letter.");
    expect(giftLine("Ben", false, null)).toBeNull();
    expect(giftLine(null, true, r)).toBeNull();
  });

  it("previews the whole plan as opened, and unread until tapped", () => {
    const p = plan({
      notes: [item({ id: "n1" })],
      moments: [
        item({ id: "late", kind: "moment", opens_at: "2031-03-14T18:00:00Z" }),
        item({ id: "early", kind: "moment", opens_at: "2031-03-14T08:00:00Z" }),
      ],
      reasons: [item({ id: "r1", kind: "reason" })],
    });
    const r = previewReceived(p, new Set(["early"]));
    expect(dayTimeline(r).map((e) => [e.id, e.open])).toEqual([
      ["early", true],
      ["late", true],
    ]);
    expect(r.opened.filter((s) => s.opened_at).map((s) => s.id)).toEqual(["early"]);
    expect(r.upcoming).toEqual([]);
    // The plan itself is untouched: a preview never marks anything read.
    expect(p.moments.every((m) => m.opened_at === null)).toBe(true);
  });

  it("counts down to a seal", () => {
    const now = at("2031-03-14T08:00:00Z").getTime();
    expect(untilLabel("2031-03-14T10:14:00Z", now)).toBe("in 2 h 14 min");
    expect(untilLabel("2031-03-14T10:00:00Z", now)).toBe("in 2 h");
    expect(untilLabel("2031-03-14T08:09:00Z", now)).toBe("in 9 min");
    expect(untilLabel("2031-03-14T08:00:20Z", now)).toBe("any moment now");
    expect(untilLabel("2031-03-14T07:59:00Z", now)).toBe("any moment now");
  });
});

describe("evening", () => {
  // 19:00 in Lagos on the day.
  const night = at("2031-03-14T18:00:00Z");
  const noon = at("2031-03-14T11:00:00Z");
  const moment = (over: Partial<SurpriseItem> = {}) =>
    item({ kind: "moment", opens_at: "2031-03-14T08:00:00Z", ...over });
  const day = (over: Partial<SurprisesReceived> = {}) => received({ days_until: 0, ...over });

  it("waits for every moment to be read", () => {
    expect(evening(day({ opened: [moment()] }), TZ, night)).toBeNull();
    const sealedTonight = sealed({ kind: "moment", opens_at: "2031-03-14T21:00:00Z" });
    expect(evening(day({ upcoming: [sealedTonight] }), TZ, night)).toBeNull();
    const read = moment({ opened_at: "2031-03-14T08:05:00Z" });
    expect(evening(day({ opened: [read] }), TZ, night)).toBe("candle");
  });

  it("lights the candle at six on the couple's clock, and not before", () => {
    expect(evening(day(), TZ, noon)).toBe("later");
    expect(evening(day(), TZ, at("2031-03-14T16:59:00Z"))).toBe("later");
    expect(evening(day(), TZ, at("2031-03-14T17:00:00Z"))).toBe("candle");
  });

  it("is over once a wish is made, told or not", () => {
    const wish = { birthday: "2031-03-14", text: "", made_at: "2031-03-14T18:00:00Z" };
    expect(evening(day({ wish }), TZ, night)).toBe("wished");
  });

  it("is nothing on any other day", () => {
    expect(evening(null, TZ, night)).toBeNull();
    expect(evening(received({ days_until: 1 }), TZ, night)).toBeNull();
  });
});

describe("a birthday gone by", () => {
  const moment = item({ id: "m1", kind: "moment", opens_at: "2031-03-14T18:00:00Z" });
  const kept: KeptBirthday = {
    birthday: "2031-03-14",
    turning: 31,
    letter: null,
    opened: [moment],
    photos: [],
    wished: true,
  };

  it("is shown as the day it was", () => {
    const d = keptDay(kept, { id: "ada", first: "Ada" });
    expect(d).toMatchObject({ on: "2031-03-14", days_until: 0, turning: 31, first_name: "Ada" });
  });

  it("keeps the seal on what was never opened, except for the one who wrote it", () => {
    expect(keptReceived(kept, false).opened[0].opened_at).toBeNull();
    expect(keptReceived(kept, true).opened[0].opened_at).toBe(moment.opens_at);
  });

  it("is fresh for a week", () => {
    const next = (days_until: number) => ({ days_until }) as BirthdayDay;
    expect(justHad(next(0))).toBe(false);
    expect(justHad(next(364))).toBe(true);
    expect(justHad(next(365))).toBe(true); // the year ahead has a 29 February
    expect(justHad(next(357))).toBe(false);
    expect(justHad(null)).toBe(false);
  });
});

describe("a morning's note", () => {
  it("is written, still to write, or not one of the seven", () => {
    const p = plan({ notes: [item()], note_dates: ["2031-03-13"] });
    expect(noteOn(p, "2031-03-10", TZ)).toEqual({ written: true });
    expect(noteOn(p, "2031-03-13", TZ)).toEqual({ written: false });
    expect(noteOn(p, "2031-03-14", TZ)).toBeNull();
  });
});

describe("the opening's photos", () => {
  const photos = [{ id: "p1", url: "https://pictures.example/1" }];

  it("shows them to the writer in the preview, and counts them in the plan", () => {
    expect(previewReceived(plan({ photos }), new Set()).photos).toEqual(photos);
    expect(planSummary(plan({ photos }))).toBe("1 photo");
  });

  it("fills the music without rushing or lingering", () => {
    expect(printTime(1)).toBe(4200);
    expect(printTime(4)).toBe(4000);
    expect(printTime(5)).toBe(3200);
  });

  it("plays the longer score for a bigger pile, and gives each photo its moment", () => {
    expect(scoreFor(0)).toBe("/occasion/score.mp3");
    expect(scoreFor(5)).toBe("/occasion/score.mp3");
    expect(scoreFor(6)).toBe("/occasion/score-long.m4a");
    expect(printTime(6)).toBe(3000);
    expect(printTime(20)).toBe(2800);
    expect(printTime(PHOTOS_MAX)).toBe(2333);
  });

  it("ends inside its music: the film, the name, the pile, the last look", () => {
    // score.mp3 is 36 s and score-long.m4a 84 s; the words and the letter need the rest.
    for (let n = 1; n <= 5; n++) expect(6000 + 4200 + printsTime(n)).toBeLessThan(35_500);
    for (let n = 6; n <= PHOTOS_MAX; n++) expect(6000 + 4200 + printsTime(n)).toBeLessThan(76_000);
    // One or two photos are not spread out: there is nothing more to see.
    expect(printsTime(2)).toBe(2 * 4200 + PRINT_LINGER + PRINT_LEAVE);
    expect(printsTime(3)).toBe(3 * 4200 + PRINT_LINGER + PRINT_SPREAD + PRINT_LEAVE);
  });

  it("spreads the pile out with every print inside the screen, the last row centred", () => {
    const sizes = Array.from({ length: 20 }, (_, i) =>
      i % 3 ? { w: 300, h: 420 } : { w: 310, h: 240 },
    );
    const at = spreadPlaces(sizes, 375, 812);
    expect(at).toHaveLength(20);
    for (const [i, p] of at.entries()) {
      expect(p.s).toBeGreaterThan(0.15);
      expect(p.s).toBeLessThanOrEqual(1);
      expect(Math.abs(p.x) + (sizes[i].w * p.s) / 2).toBeLessThanOrEqual(375 / 2);
      expect(Math.abs(p.y) + (sizes[i].h * p.s) / 2).toBeLessThanOrEqual(812 / 2);
    }
    // No two share a place.
    expect(new Set(at.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`)).size).toBe(20);
    // Seven on a wide screen: a short last row sits in the middle, not to one side.
    const seven = spreadPlaces(
      Array.from({ length: 7 }, () => ({ w: 400, h: 500 })),
      1280,
      800,
    );
    const lastRow = seven.filter((p) => p.y === Math.max(...seven.map((q) => q.y)));
    expect(lastRow.reduce((sum, p) => sum + p.x, 0)).toBeCloseTo(0);
    // A small print is never blown up to fill its place.
    const small = Array.from({ length: 3 }, () => ({ w: 40, h: 40 }));
    expect(spreadPlaces(small, 375, 812)[0].s).toBe(1);
  });
});

import { describe, expect, it } from "vitest";

import type { PrayerIdea } from "@/lib/api/types";
import type { LookupResult } from "./scripture";
import {
  addLabel,
  buildPoints,
  defaultTicked,
  resolveVerses,
  roomLine,
  toggleTick,
} from "./suggest";

const idea = (over: Partial<PrayerIdea> = {}): PrayerIdea => ({
  title: "Peace before Thursday",
  text: "Lord, steady him.",
  scripture: "Philippians 4:6-7",
  ...over,
});

const found: LookupResult = {
  ok: true,
  scripture: { reference: "Philippians 4:6-7", text: "Do not be anxious.", translation: "WEB" },
};
const missing: LookupResult = { ok: false, failure: { kind: "unavailable", message: "x" } };

describe("defaultTicked", () => {
  it("ticks everything when there is room", () => {
    expect([...defaultTicked(4, 10)]).toEqual([0, 1, 2, 3]);
  });
  it("never ticks more than the room left", () => {
    expect([...defaultTicked(5, 2)]).toEqual([0, 1]);
    expect(defaultTicked(3, 0).size).toBe(0);
    expect(defaultTicked(3, -1).size).toBe(0);
  });
});

describe("toggleTick", () => {
  it("refuses a tick past the room but always allows unticking", () => {
    const full = defaultTicked(3, 2);
    expect(toggleTick(full, 2, 2)).toEqual(full);
    expect([...toggleTick(full, 0, 2)]).toEqual([1]);
    expect([...toggleTick(toggleTick(full, 0, 2), 2, 2)].sort()).toEqual([1, 2]);
  });
});

describe("labels", () => {
  it("counts the ticked prayers", () => {
    expect(addLabel(0)).toBe("Add prayers");
    expect(addLabel(1)).toBe("Add 1 prayer");
    expect(addLabel(3)).toBe("Add 3 prayers");
  });
  it("only mentions room when it is short", () => {
    expect(roomLine(10)).toBeNull();
    expect(roomLine(1)).toContain("1 more");
    expect(roomLine(3)).toContain("3 more");
    expect(roomLine(0)).toBe("This week is full.");
  });
});

describe("resolveVerses", () => {
  it("looks up only ideas with a reference, and survives a throwing lookup", async () => {
    const calls: string[] = [];
    const out = await resolveVerses(
      [idea(), idea({ scripture: "" }), idea({ scripture: "Psalm 23" })],
      async (r) => {
        calls.push(r);
        if (r === "Psalm 23") throw new Error("boom");
        return found;
      },
    );
    expect(calls).toEqual(["Philippians 4:6-7", "Psalm 23"]);
    expect(out).toEqual([found, null, null]);
  });
});

describe("buildPoints", () => {
  it("builds id-less points after the existing ones, with the verse when found", () => {
    const [a, b] = buildPoints(
      [idea(), idea({ title: " Rest ", scripture: "" })],
      [found, null],
      3,
    );
    expect(a).toMatchObject({
      id: "",
      position: 3,
      scripture: "Philippians 4:6-7",
      verse: "Do not be anxious.",
      weekdays: [],
    });
    expect(b).toMatchObject({
      id: "",
      position: 4,
      title: "Rest",
      scripture: undefined,
      verse: undefined,
    });
  });
  it("drops the reference when the lookup failed", () => {
    const [a] = buildPoints([idea()], [missing], 0);
    expect(a.scripture).toBeUndefined();
    expect(a.verse).toBeUndefined();
  });
});

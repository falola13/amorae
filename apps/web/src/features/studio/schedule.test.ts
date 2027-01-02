import { describe, expect, it } from "vitest";

import birthday from "./contract/fixtures/birthday.json";
import valentine from "./contract/fixtures/valentine.json";
import { previewAt } from "./project";
import { addCalendarDays, calendarDaysBetween, planOf, resolveWall, wallAt } from "./schedule";
import { documentSchema } from "./schemas";

const dinner = documentSchema.parse(valentine);
const thirty = documentSchema.parse(birthday);
const at = (iso: string) => Date.parse(iso);

describe("clock times", () => {
  it("reads Lagos an hour ahead", () => {
    expect(resolveWall("2027-02-07", "08:00", "Africa/Lagos")).toEqual({
      ok: true,
      at: at("2027-02-07T07:00:00Z"),
      offset: 60,
    });
    expect(wallAt(at("2027-06-14T23:00:00Z"), "Africa/Lagos")).toEqual({
      date: "2027-06-15",
      time: "00:00",
      offset: 60,
    });
  });
  it("knows a time the clocks skip", () => {
    expect(resolveWall("2027-03-14", "02:30", "America/New_York")).toEqual({
      ok: false,
      why: "missing",
    });
  });
  it("asks which, for a time that comes twice", () => {
    const twice = resolveWall("2027-11-07", "01:30", "America/New_York");
    expect(twice).toEqual({ ok: false, why: "twice", choices: [-240, -300] });
    expect(resolveWall("2027-11-07", "01:30", "America/New_York", -300)).toMatchObject({
      ok: true,
      at: at("2027-11-07T06:30:00Z"),
    });
  });
  it("counts calendar days over a leap day and a year's end", () => {
    expect(addCalendarDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addCalendarDays("2027-01-10", -30)).toBe("2026-12-11");
    expect(calendarDaysBetween("2026-12-11", "2027-01-10")).toBe(30);
  });
});

describe("a plan", () => {
  it("is the worked example's two instants", () => {
    const plan = planOf(dinner);
    expect(plan.releases.map((r) => r.opens_at)).toEqual([
      "2027-02-07T07:00:00.000Z",
      "2027-02-14T18:00:00.000Z",
    ]);
    expect(plan.discoveryAt).toBe(at("2027-02-07T07:00:00Z"));
    expect(plan.finalAt).toBe(at("2027-02-14T18:00:00Z"));
  });
  it("starts a thirty day countdown at local midnight", () => {
    const plan = planOf(thirty);
    expect(plan.startsAt).toBe(at("2027-05-15T23:00:00Z"));
    expect(plan.discoveryAt).toBe(plan.startsAt);
    expect(plan.finalAt).toBe(at("2027-06-14T23:00:00Z"));
    expect(plan.releases).toHaveLength(7);
  });
});

describe("the preview", () => {
  it("shows nothing a millisecond early, and the letter on the instant", () => {
    const opens = at("2027-02-07T07:00:00Z");
    expect(previewAt("x", dinner, [], opens - 1)).toBeNull();
    const first = previewAt("x", dinner, [], opens);
    expect(first?.stage).toBe("active");
    expect(first?.chapters.map((c) => c.label)).toEqual(["A note first"]);
    // Nothing of the finale: not its words, its name or how many scenes it has.
    expect(JSON.stringify(first)).not.toMatch(/Tonight|At dinner|window seat|countdown/);
  });
  it("walks every stage", () => {
    const final = at("2027-06-14T23:00:00Z");
    const stage = (t: number) => previewAt("x", thirty, [], t)?.stage;
    expect(stage(at("2027-05-15T23:00:00Z") - 1)).toBeUndefined();
    expect(previewAt("x", thirty, [], final)?.countdown).toBeUndefined();
    expect(stage(final - 1)).toBe("active");
    expect(stage(final)).toBe("final");
    expect(stage(final + 48 * 3_600_000)).toBe("archived");
  });
  it("lists only the photographs its own chapters show", () => {
    const shown = crypto.randomUUID();
    const later = crypto.randomUUID();
    const hero = (asset_id: string) => ({ title: "x", photo: { asset_id, alt: "" } });
    const d = {
      ...dinner,
      blocks: dinner.blocks.map((b, i) =>
        i === 0
          ? {
              ...b,
              kind: "memory" as const,
              variant: "feature",
              props: { body: "", ...hero(shown) },
            }
          : i === 1
            ? { ...b, props: hero(later) }
            : b,
      ),
    } as typeof dinner;
    const assets = [shown, later].map((id) => ({
      id,
      state: "ready" as const,
      byte_count: 1,
      url: `/api/v1/studio/media/x/${id}`,
    }));
    const first = previewAt("x", d, assets, at("2027-02-07T07:00:00Z"));
    expect(first?.chapters[0].assets.map((a) => a.id)).toEqual([shown]);
    expect(JSON.stringify(first)).not.toContain(later);
  });
});

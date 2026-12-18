import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ChallengeSuggestion } from "@/lib/api/types";
import {
  acceptOverrides,
  amount,
  categoryName,
  clampDays,
  countProgress,
  daysReached,
  firstLatestLine,
  ideaMeta,
  ideaSeen,
  logFirstLatest,
  markIdeaSeen,
  parseValue,
  planPreview,
  promptPreview,
  resizePrompts,
  tweaksLeftLabel,
} from "./ideas";

const idea = (over: Partial<ChallengeSuggestion> = {}): ChallengeSuggestion => ({
  id: "s1",
  title: "Water week",
  why: "You both said you were tired.",
  category: "health",
  kind: "together",
  days: 21,
  measure: "count",
  unit: "glasses",
  daily_target: 8,
  prompts: ["Drink your eight glasses."],
  created_at: "2026-12-18T10:00:00Z",
  expires_at: "2026-12-21T10:00:00Z",
  tweaks_left: 5,
  ...over,
});

describe("ideaMeta", () => {
  it("names the length, the daily amount and who", () => {
    expect(ideaMeta(idea())).toBe("21 days · 8 glasses a day · together");
  });
  it("says just you for a mine idea and has no amount for a tick-off one", () => {
    expect(
      ideaMeta(idea({ kind: "mine", measure: "check", unit: "", daily_target: null, days: 7 })),
    ).toBe("7 days · just you");
  });
  it("describes a log by what is noted down", () => {
    expect(ideaMeta(idea({ measure: "log", unit: "kg", daily_target: null }))).toBe(
      "21 days · log kg each day · together",
    );
  });
});

describe("promptPreview", () => {
  it("shows one repeated line as the same each day", () => {
    expect(promptPreview(["Pray together."])).toEqual(["Same each day: Pray together."]);
  });
  it("shows the first three days otherwise", () => {
    expect(promptPreview(["a", "b", "c", "d"])).toEqual(["Day 1: a", "Day 2: b", "Day 3: c"]);
  });
  it("treats a plan of identical days like one line", () => {
    expect(planPreview(["x", "x", "x"])).toEqual(["Same each day: x"]);
  });
});

describe("acceptOverrides", () => {
  const base = {
    title: "Water week",
    days: 21,
    unit: "glasses",
    dailyTarget: 8,
    kind: "together" as const,
  };
  it("sends nothing when nothing changed", () => {
    expect(acceptOverrides(idea(), base)).toEqual({});
  });
  it("sends only what differs", () => {
    expect(
      acceptOverrides(idea(), { ...base, title: " Hydrate ", dailyTarget: 6, kind: "mine" }),
    ).toEqual({ title: "Hydrate", daily_target: 6, kind: "mine" });
  });
  it("resizes a per-day plan when the days change, but leaves a single line alone", () => {
    const per = idea({ days: 3, prompts: ["a", "b", "c"] });
    expect(acceptOverrides(per, { ...base, days: 5 }).prompts).toEqual(["a", "b", "c", "c", "c"]);
    expect(acceptOverrides(idea(), { ...base, days: 10 })).toEqual({ days: 10 });
  });
  it("carries a chosen start", () => {
    expect(acceptOverrides(idea(), { ...base, startedOn: "2026-12-20" })).toEqual({
      started_on: "2026-12-20",
    });
  });
});

describe("resizePrompts / clampDays", () => {
  it("trims", () => expect(resizePrompts(["a", "b", "c"], 2)).toEqual(["a", "b"]));
  it("keeps days within 3 to 100", () => {
    expect(clampDays(1)).toBe(3);
    expect(clampDays(500)).toBe(100);
    expect(clampDays(Number.NaN)).toBe(3);
  });
});

describe("numbers", () => {
  it("shows count progress against the target", () => {
    expect(countProgress(5, 8, "glasses")).toBe("5 / 8 glasses");
    expect(countProgress(null, 8, "glasses")).toBe("0 / 8 glasses");
  });
  it("formats amounts without stray decimals", () => {
    expect(amount(2.5, "km")).toBe("2.5 km");
    expect(amount(8, "")).toBe("8");
  });
  it("parses a typed value and refuses nonsense", () => {
    expect(parseValue("7")).toBe(7);
    expect(parseValue(" 7,5 ")).toBe(7.5);
    expect(parseValue("")).toBeNull();
    expect(parseValue("-1")).toBeNull();
    expect(parseValue("abc")).toBeNull();
    expect(parseValue("20000000")).toBeNull();
  });
  it("finds the first and latest logged value in day order", () => {
    const days = [{ n: 3, value: 80 }, { n: 1, value: 82 }, { n: 2, value: null }, { n: 4 }];
    expect(logFirstLatest(days)).toEqual({ first: 82, latest: 80 });
    expect(firstLatestLine({ first: 82, latest: 80 }, "kg")).toBe("Started at 82 kg, now 80 kg");
    expect(logFirstLatest([{ n: 1 }])).toBeNull();
  });
  it("keeps each side's values apart", () => {
    const days = [
      { n: 1, value: 1, partner_value: 10 },
      { n: 2, value: 2, partner_value: 20 },
    ];
    expect(logFirstLatest(days, "partner")).toEqual({ first: 10, latest: 20 });
    expect(daysReached(days, 2)).toBe(1);
    expect(daysReached(days, 2, "partner")).toBe(2);
  });
});

describe("labels", () => {
  it("counts changes left", () => {
    expect(tweaksLeftLabel(2)).toBe("2 changes left");
    expect(tweaksLeftLabel(1)).toBe("1 change left");
    expect(tweaksLeftLabel(0)).toBe("No changes left");
  });
  it("falls back for a category it does not know", () => {
    expect(categoryName("health")).toBe("Health");
    expect(categoryName("astronomy")).toBe("Something new");
  });
});

describe("seen ideas", () => {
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
  it("remembers an idea by id", () => {
    expect(ideaSeen("a")).toBe(false);
    markIdeaSeen("a");
    expect(ideaSeen("a")).toBe(true);
    expect(ideaSeen("b")).toBe(false);
  });
});

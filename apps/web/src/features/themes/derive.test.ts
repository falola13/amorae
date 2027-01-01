import { describe, expect, it } from "vitest";

import type { ThemeEntry, ThemeSummary } from "@/lib/api/types";
import { activeTheme, answeredPoints, newsLine, pointName } from "./derive";

const theme = (year: number, active: boolean): ThemeSummary => ({
  year,
  active,
  title: `Theme ${year}`,
  scripture: { reference: "Psalm 1:3", version: "KJV", text: "Words" },
  artwork: { url: "/themes/x.webp", alt: "Artwork", width: 10, height: 10 },
  latest: null,
});

const entry = (over: Partial<ThemeEntry>): ThemeEntry => ({
  id: "e",
  author_id: "a",
  kind: "answered",
  private: false,
  line_id: null,
  text: "words",
  date: "2027-02-01",
  ...over,
});

describe("activeTheme", () => {
  it("is the year they are in, and never an older one standing in for it", () => {
    expect(activeTheme(undefined)).toBeUndefined();
    expect(activeTheme([theme(2028, true), theme(2027, false)])?.year).toBe(2028);
    expect(activeTheme([theme(2027, false)])).toBeUndefined();
  });
});

describe("newsLine", () => {
  const on = (date: string) => newsLine({ kind: "testimony", date }, "Ben", "2027-03-01");
  it("says what the partner added today or yesterday, across a month's end", () => {
    expect(on("2027-03-01")).toBe("Ben shared a testimony today");
    expect(on("2027-02-28")).toBe("Ben shared a testimony yesterday");
  });
  it("says nothing of older things, or of nothing", () => {
    expect(on("2027-02-27")).toBeNull();
    expect(newsLine(null, "Ben", "2027-03-01")).toBeNull();
  });
});

describe("prayer points", () => {
  it("counts only answers that name one", () => {
    const found = answeredPoints([
      entry({ line_id: "p1" }),
      entry({ line_id: null }),
      entry({ kind: "testimony", line_id: null }),
    ]);
    expect([...found]).toEqual(["p1"]);
  });
  it("goes by its title, or its words when it has none", () => {
    expect(pointName({ id: "1", kind: "prayer", title: "Planting", text: "x", ours: false })).toBe(
      "Planting",
    );
    expect(pointName({ id: "1", kind: "prayer", text: "A home", ours: true })).toBe("A home");
  });
});

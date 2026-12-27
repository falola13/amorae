import { describe, expect, it } from "vitest";

import { before, step } from "./trail";

describe("trail", () => {
  it("adds a new screen, and drops one on the way back", () => {
    const there = step(step([], "/together"), "/together/events");
    expect(there).toEqual(["/together", "/together/events"]);
    expect(step(there, "/together")).toEqual(["/together"]);
  });

  it("ignores the same screen twice", () => {
    expect(step(["/"], "/")).toEqual(["/"]);
  });

  it("names the screen before, recorded yet or not", () => {
    expect(before(["/", "/inbox"], "/inbox")).toBe("/");
    expect(before(["/"], "/inbox")).toBe("/");
    expect(before(["/inbox"], "/inbox")).toBeNull();
  });
});

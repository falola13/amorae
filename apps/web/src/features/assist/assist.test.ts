import { beforeEach, describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/errors";
import { ideaFor, useIdea } from "@/lib/store/idea";
import { assistWrites } from "./api";
import { localIdea } from "./local";
import { fileOf } from "./make-picture";
import { needsBoth } from "./shared";

const TODAY = "2027-01-01";
const idea = (line: string, canMake = true) => localIdea(line, TODAY, canMake);

describe("working an idea out on the phone", () => {
  it.each([
    ["A calm birthday surprise", { kind: "surprise", occasion: "birthday", style: "minimalist" }],
    [
      "Something for Valentine’s, a letter each day",
      { kind: "surprise", occasion: "valentine", run: "valentine-week" },
    ],
    ["letters for no reason", { kind: "surprise", occasion: "just-because", run: "" }],
    ["photos of our garden", { kind: "surprise", occasion: "custom", style: "botanical" }],
    ["birthday dinner tomorrow", { kind: "plan", occasion: "", date: "2027-01-02" }],
    ["Movie tonight", { kind: "plan", date: TODAY }],
    ["fix the gate", { kind: "plan", date: "", title: "Fix the gate" }],
  ])("%s", (line, want) => expect(idea(line)).toMatchObject(want));

  it("is always a plan where a surprise can't be made", () =>
    expect(idea("a birthday surprise", false).kind).toBe("plan"));
  it("keeps a long line to a title's length, on a whole word", () => {
    const { title } = idea(`walk ${"somewhere ".repeat(20)}`);
    expect(title.length).toBeLessThanOrEqual(80);
    expect(title).toMatch(/somewhere$/);
  });
});

describe("an idea on its way to a form", () => {
  beforeEach(() => useIdea.getState().clear());
  it("only fills in the form it was meant for", () => {
    const plan = idea("lunch");
    const turn = String(useIdea.getState().give(plan));
    expect(ideaFor(turn, "plan")).toEqual(plan);
    expect(ideaFor(turn, "surprise")).toBeUndefined();
    expect(ideaFor("0", "plan")).toBeUndefined();
    expect(ideaFor(null, "plan")).toBeUndefined();
    useIdea.getState().clear();
    expect(ideaFor(turn, "plan")).toBeUndefined();
  });
});

describe("what is typed for help", () => {
  // A write that may queue is saved on the device until it is sent.
  it.each(Object.entries(assistWrites))("%s is never kept to send later", (_, write) => {
    expect(write.onlineOnly).toBe(true);
    expect(write.handlesError).toBe(true);
  });
  it("refreshes the image allowance after every attempt", () => {
    expect(assistWrites.picture.invalidates).toContainEqual(["assist-pictures"]);
  });
  it("turns a made picture into a file like any other", async () => {
    const file = fileOf({ mime: "image/jpeg", data: btoa("abc") });
    expect(file.type).toBe("image/jpeg");
    expect(await file.text()).toBe("abc");
  });
});

describe("help that needs a yes from both", () => {
  it("knows that refusal from any other", () => {
    expect(needsBoth(new ApiError(409, "ai_not_agreed", ""))).toBe(true);
    expect(needsBoth(new ApiError(409, "suggestions_failed", ""))).toBe(false);
    expect(needsBoth(null)).toBe(false);
  });

  it("asks for today's question again after either answer", () => {
    for (const w of [assistWrites.agreeShared, assistWrites.withdrawShared])
      expect(w.invalidates).toContainEqual(["questions", "today"]);
  });
});

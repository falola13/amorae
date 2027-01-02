import { describe, expect, it } from "vitest";

import { openingTurn } from "./opening";
import type { ReceivedSummary } from "./schemas";

const surprise = (over: Partial<ReceivedSummary> = {}): ReceivedSummary => ({
  id: "one",
  stage: "final",
  unopened: 1,
  latest_at: "2031-03-14T00:00:00Z",
  ...over,
});
const day = {
  anniversary: false,
  birthday: null as string | null,
  received: [] as ReceivedSummary[] | null | undefined,
  timezone: "UTC",
  seen: () => false,
};
const who = (over: Partial<typeof day>) => openingTurn({ ...day, ...over }).who;

describe("openingTurn", () => {
  it("leaves an ordinary day alone", () => expect(who({})).toBe("nobody"));

  it("gives the anniversary the day over everything", () =>
    expect(who({ anniversary: true, birthday: "2031-03-14", received: [surprise()] })).toBe(
      "anniversary",
    ));

  it("plays the usual birthday opening when nothing was made for the day", () =>
    expect(who({ birthday: "2031-03-14" })).toBe("birthday"));

  it("lets a surprise for the birthday stand in for it, once its last chapter is open", () => {
    expect(who({ birthday: "2031-03-14", received: [surprise()] })).toBe("studio");
    expect(who({ birthday: "2031-03-14", received: [surprise({ stage: "active" })] })).toBe(
      "birthday",
    );
    expect(who({ birthday: "2031-03-14", received: [surprise({ stage: "countdown" })] })).toBe(
      "birthday",
    );
  });

  it("never follows one opening with the other", () => {
    const birthday = "2031-03-14";
    expect(who({ birthday, received: [surprise({ unopened: 0 })] })).toBe("nobody");
    expect(who({ birthday, received: [surprise()], seen: () => true })).toBe("nobody");
  });

  it("doesn't let yesterday's surprise take the birthday", () =>
    expect(
      who({ birthday: "2031-03-14", received: [surprise({ latest_at: "2031-03-13T20:00:00Z" })] }),
    ).toBe("birthday"));

  it("reads the day where the couple is, not in UTC", () =>
    expect(
      who({
        birthday: "2031-03-14",
        timezone: "Africa/Lagos",
        received: [surprise({ latest_at: "2031-03-13T23:00:00Z" })],
      }),
    ).toBe("studio"));

  it("waits for the answer, and carries on without one", () => {
    expect(who({ birthday: "2031-03-14", received: undefined })).toBe("nobody");
    expect(who({ birthday: "2031-03-14", received: null })).toBe("birthday");
  });

  it("announces the next of several that hasn't been seen", () => {
    const turn = openingTurn({
      ...day,
      received: [surprise(), surprise({ id: "two" })],
      seen: (id) => id === "one",
    });
    expect(turn).toMatchObject({ who: "studio", surprise: { id: "two" } });
  });
});

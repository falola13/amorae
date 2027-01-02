import { describe, expect, it } from "vitest";

import type { Summary } from "../schemas";
import { aheadOfSchedule, progressOf, summaryLine } from "./lines";

const now = Date.parse("2027-06-01T12:00:00Z");
const one = (x: Partial<Summary>): Summary => ({
  id: "0190b6a0-0000-7000-8000-000000000001",
  title: "For you",
  occasion: "birthday",
  event_date: "2027-06-15",
  template_id: "cinema",
  state: "published",
  revision: 2,
  published_revision: 2,
  unpublished_changes: false,
  discovery_at: "2027-06-08T07:00:00Z",
  final_at: "2027-06-15T07:00:00Z",
  updated_at: "2027-05-01T00:00:00Z",
  ...x,
});

describe("where a thing of mine has got to", () => {
  it("follows the clock", () => {
    expect(progressOf(one({}), now)).toBe("scheduled");
    expect(summaryLine(one({}), now)).toContain("Hidden until 8 June");
    expect(summaryLine(one({ discovery_at: "2027-06-01T07:00:00Z" }), now)).toContain("has begun");
    expect(progressOf(one({ final_at: "2027-06-01T07:00:00Z" }), now)).toBe("finished");
  });
  it("takes the server's word that it is over", () => {
    const over = one({ state: "archived", final_at: "2027-06-01T07:00:00Z" });
    expect(progressOf(over, now)).toBe("finished");
    expect(summaryLine(over, now)).not.toContain("Not scheduled");
  });
  it("lets something stopped in time be started again", () => {
    expect(progressOf(one({ state: "cancelled", discovery_at: undefined }), now)).toBe("making");
    expect(progressOf(one({ state: "cancelled", discovery_at: "2027-05-01T07:00:00Z" }), now)).toBe(
      "finished",
    );
  });
  it("says when the latest changes haven't been scheduled", () => {
    expect(aheadOfSchedule(one({}), now)).toBe(false);
    expect(summaryLine(one({ unpublished_changes: true }), now)).toContain("aren’t scheduled");
    // Nothing left to open, so there is nothing to schedule them for.
    expect(
      aheadOfSchedule(one({ unpublished_changes: true, final_at: "2027-06-01T07:00:00Z" }), now),
    ).toBe(false);
    expect(aheadOfSchedule(one({ state: "draft" }), now)).toBe(false);
  });
  it("calls a draft a draft", () => {
    expect(progressOf(one({ state: "draft", discovery_at: undefined }), now)).toBe("making");
  });
});

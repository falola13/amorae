import { describe, expect, it } from "vitest";

import { keys } from "@/lib/query/keys";
import { studioWrites } from "./writes";

describe("a surprise on a shared phone", () => {
  // A write that may queue is saved on the device until it is sent.
  it.each(Object.entries(studioWrites))("%s is never kept to send later", (_, write) => {
    expect(write.onlineOnly).toBe(true);
    expect(write.handlesError).toBe(true);
  });
  it("keeps what was made and what was sent under different keys", () => {
    expect(keys.studioOwn[1]).not.toBe(keys.studioReceived[1]);
  });
});

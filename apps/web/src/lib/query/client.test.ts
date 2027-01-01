import { describe, expect, it } from "vitest";

import { networkError } from "@/lib/api/envelope";
import { ApiError } from "@/lib/api/errors";
import { retryHiccup, untilAwake } from "./client";

const status = (n: number) => new ApiError(n, "code", "message");

describe("asking again", () => {
  it("covers a server that failed or never answered", () => {
    expect(retryHiccup(0, networkError())).toBe(true);
    expect(retryHiccup(1, status(502))).toBe(true);
    expect(retryHiccup(2, status(502))).toBe(false);
  });

  it("never covers an answer", () => {
    for (const n of [400, 401, 404, 429]) {
      expect(retryHiccup(0, status(n))).toBe(false);
      expect(untilAwake.retry(0, status(n))).toBe(false);
    }
  });

  it("waits out a server that needs a minute to wake, and then stops", () => {
    // Each try is held for the client's ten seconds, then the pause before the next.
    let waited = 10;
    let tries = 0;
    while (untilAwake.retry(tries, networkError())) {
      waited += untilAwake.retryDelay(tries) / 1000 + 10;
      tries += 1;
    }
    expect(waited).toBeGreaterThan(75);
    expect(waited).toBeLessThan(150);
  });
});

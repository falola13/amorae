import { describe, expect, it } from "vitest";

import { cityLabel } from "./zone";

describe("cityLabel", () => {
  it("shows the city only", () => {
    expect(cityLabel("America/New_York")).toBe("New York");
    expect(cityLabel("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(cityLabel("UTC")).toBe("UTC");
    expect(cityLabel(undefined)).toBe("");
  });
});

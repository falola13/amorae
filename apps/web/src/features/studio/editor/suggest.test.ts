import { describe, expect, it } from "vitest";

import { palette, templates } from "../registry";
import { suggest } from "./suggest";

describe("preset suggestions", () => {
  it("knows the words people use", () => {
    expect(suggest("Something cinematic, like a film")[0].templateId).toBe("cinema");
    expect(suggest("vintage PAPER please")[0].templateId).toBe("memory-book");
    expect(suggest("elegant")[0].templateId).toBe("editorial");
  });
  it("takes a colour on its own", () => {
    expect(suggest("the sea")).toEqual([
      { templateId: "editorial", paletteId: "sea-mist", motion: undefined },
    ]);
  });
  it("says nothing when it doesn't know", () => {
    expect(suggest("")).toEqual([]);
    expect(suggest("qwerty")).toEqual([]);
  });
  it("only ever names looks that exist", () => {
    const all = "cinema paper elegant simple garden fun warm plum sea gold sage orange white";
    for (const word of all.split(" "))
      for (const s of suggest(word)) {
        expect(templates.some((t) => t.id === s.templateId)).toBe(true);
        if (s.paletteId) expect(palette(s.paletteId)).toBeDefined();
      }
  });
});

import { describe, expect, it } from "vitest";

import { dropAllFiles, dropFile, keepFile, keptFile } from "./kept-files";

describe("a picture kept with a draft", () => {
  it("says it wasn't kept where there is nowhere to keep it, and never throws", async () => {
    expect(await keepFile("flyer", new Blob(["x"]))).toBe(false);
    expect(await keptFile("flyer")).toBeNull();
    await expect(dropFile("flyer")).resolves.toBeUndefined();
    await expect(dropAllFiles()).resolves.toBeUndefined();
  });
});

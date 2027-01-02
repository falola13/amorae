import { describe, expect, it } from "vitest";

import { splitWords } from "./picture-words";

describe("words asked for in a picture", () => {
  it.each([
    [
      "A pear tree by a kitchen window as the background, with Happy 30th Birthday Sam",
      "A pear tree by a kitchen window",
      "Happy 30th Birthday Sam",
    ],
    ['roses on a table with "All my love"', "roses on a table", "All my love"],
    ["a beach at sunset saying I miss you", "a beach at sunset", "I miss you"],
    ["Happy birthday Sam, a cake with candles", "a cake with candles", "Happy birthday Sam"],
    ["mountains and the words Well done", "mountains", "Well done"],
  ])("%s", (asked, scene, words) => {
    expect(splitWords(asked)).toEqual({ scene, words });
  });

  it.each([
    "a happy dog in a field",
    "a vase with roses",
    "two chairs by the sea",
    "a merry fireplace",
  ])("leaves a plain scene alone: %s", (asked) => {
    expect(splitWords(asked)).toEqual({ scene: asked, words: "" });
  });
});

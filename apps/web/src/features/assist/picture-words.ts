// A picture never has writing in it: the artist spells badly, and is told not
// to try. People ask for it all the same ("a pear tree, with Happy 30th Ben"),
// so the words are taken out here and offered for the front page instead.

const QUOTED =
  /(?:^|[\s,.;]+)(?:(?:with|and)\s+)?(?:(?:the\s+)?(?:words?|text|writing|title)\s+|(?:that\s+)?(?:says?|saying|reads?|reading|written)\s+)?["“”]([^"“”]{2,80})["“”]\s*(?:on (?:it|top)|written on it)?/iu;
const SAYING =
  /(?:^|[\s,.;]+)(?:(?:with|and)\s+)?(?:(?:the\s+)?(?:words?|text|writing|title)\s+|(?:that\s+)?(?:says?|saying|reads|reading)\s+)([^,.;]{2,80})/iu;
const GREETING =
  /(?:^|[\s,.;]+)(?:(?:with|and)\s+)?((?:a\s+)?(?:happy|merry|congratulations|congrats|i love you|i miss you|thank you|well done|get well)\b[^,.;]{0,70})/iu;

/** What to draw, and the words they wanted written on it. */
export function splitWords(asked: string): { scene: string; words: string } {
  for (const [i, pattern] of [QUOTED, SAYING, GREETING].entries()) {
    const found = pattern.exec(asked);
    if (!found) continue;
    const words = found[1].trim().replace(/^a\s+/iu, "");
    // "A happy dog" is a thing to draw; "Happy birthday" is a thing to write.
    if (
      i === 2 &&
      /^(?:happy|merry)\s/iu.test(words) &&
      !/^(?:happy|merry)\s+(?:\d+\w*\s+)?(?:birthday|anniversary|christmas|easter|new year|valentine|mother|father|holidays?)/iu.test(
        words,
      )
    )
      continue;
    const scene = (asked.slice(0, found.index) + " " + asked.slice(found.index + found[0].length))
      .replace(/\b(?:as|for)\s+(?:the|a)\s+background\b/giu, "")
      .replace(/\s+([,.;])/gu, "$1")
      .replace(/\s{2,}/gu, " ")
      .replace(/^[\s,.;]+|[\s,;]+$/gu, "")
      .replace(/\s+(?:with|and)$/iu, "");
    return { scene, words };
  }
  return { scene: asked.trim(), words: "" };
}

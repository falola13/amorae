import { describe, expect, it } from "vitest";

import valentine from "../contract/fixtures/valentine.json";
import * as c from "../editor/commands";
import { chapterOf } from "../project";
import { template } from "../registry";
import { lookOf } from "../renderer/look";
import { chapterSchema, documentSchema } from "../schemas";
import { plainCard, styleOf } from "./catalog.mjs";
import { posterLines } from "./render.mjs";
import { artScene, artStyle, atelierKey } from "./collection";

const doc = documentSchema.parse(valentine);

describe("the Studio collection", () => {
  it.each([
    "bloom",
    "print",
    "tide",
    "orbit",
    "snap",
    "party",
    "ribbon",
    "candle",
    "made",
  ] as const)("writes fresh manual pages and reads them from the settled %s chapter", (key) => {
    const preset = template(`atelier-${key}`)!;
    const styled = c.applyTemplate(doc, preset);
    expect(styled.blocks.map(({ id, props }) => [id, props])).toEqual(
      doc.blocks.map(({ id, props }) => [id, props]),
    );
    expect(styled.releases).toBe(doc.releases);
    const fresh = c.addRelease(styled, { date: "2030-02-14", time: "12:00" });
    const release = fresh.releases.at(-1)!;
    const withPages = c.addAtelierPages(fresh, release.id, true);
    const saved = documentSchema.parse(JSON.parse(JSON.stringify(withPages)));
    expect(fresh.releases.at(-1)!.block_ids).toEqual([]);
    expect(c.addAtelierPages(withPages, release.id, true)).toBe(withPages);
    expect(c.styleOf(saved)).toEqual({ kind: "style", theme: styled.theme, patterns: [] });

    const chapter = chapterSchema.parse(chapterOf(saved, saved.releases.at(-1)!, []));
    const look = lookOf(chapter.theme);
    expect(look.atelier).toBe(key);
    expect(artStyle(key, look).scale).toBe(1);
    expect(chapter.scenes.every((scene) => scene.advance === "manual")).toBe(true);
    expect(
      chapter.scenes.map(
        (scene) =>
          artScene(
            look,
            chapter.blocks.find((b) => scene.block_ids.includes(b.id)),
          )?.kind,
      ),
    ).toEqual(["cover", "letter", "final"]);
  });

  const made: c.MadeLook = {
    card: {
      layout: "label",
      pattern: "checks",
      strength: "bold",
      case: "upper",
      size: "huge",
      tilt: "left",
      edge: "line",
    },
    font: "caveat",
    colors: { paper: "#fffaf0", ink: "#3a1d24", muted: "#6d4a50", accent: "#b3243c" },
  };

  it("draws a card designed for them, through saving and sending", () => {
    const saved = documentSchema.parse(JSON.parse(JSON.stringify(c.applyMade(doc, made))));
    expect(c.madeOf(saved.theme)).toEqual(made);
    expect(saved.releases).toEqual(doc.releases);
    const look = lookOf(chapterSchema.parse(chapterOf(saved, saved.releases[0], [])).theme);
    expect(look.atelier).toBe("made");
    expect(look.colors).toEqual(made.colors);
    expect(artStyle("made", look)).toMatchObject({ heading: "caveat", card: made.card });
  });

  it("leaves the design behind when another look is chosen", () => {
    const next = c.applyTemplate(c.applyMade(doc, made), template("atelier-party")!);
    expect(next.theme.design).toBeUndefined();
    expect(c.madeOf(next.theme)).toBeNull();
    expect(documentSchema.safeParse(next).success).toBe(true);
  });

  it("only ever makes class names out of our own choices", () => {
    const style = { key: "made", version: 1, heading: "caveat", sound: false, motion: false };
    const card = { ...made.card, layout: 'x" onload="', pattern: undefined };
    expect(styleOf({ ...style, card }).card).toEqual({
      ...made.card,
      layout: plainCard.layout,
      pattern: plainCard.pattern,
    });
    expect(styleOf({ ...style, key: "party", card }).card).toBeUndefined();
  });

  it("stacks a poster's words in lines of a like length", () => {
    expect(posterLines("Happy birthday,\nSam")).toEqual(["Happy", "birthday,", "Sam"]);
    expect(posterLines("Another year of you")).toEqual(["Another", "year of", "you"]);
    expect(posterLines("  ")).toEqual([]);
  });

  it("reads what it has no artwork for on the native path, and edits on its own", () => {
    expect(atelierKey("atelier-bloom", 2)).toBeUndefined();
    const chapter = chapterOf(doc, doc.releases[0], []);
    const unknown = chapterSchema.parse({
      ...chapter,
      theme: { ...chapter.theme, template_id: "retired" },
    });
    expect(lookOf(unknown.theme).atelier).toBeUndefined();
    const styled = c.applyTemplate(doc, template("atelier-bloom")!);
    expect(lookOf(c.updateThemeLook(styled, { scale: "small" }).theme).atelier).toBe("bloom");
    expect(artStyle("bloom", lookOf(c.updateTheme(styled, { quiet: true }).theme)).sound).toBe(
      false,
    );
  });
});

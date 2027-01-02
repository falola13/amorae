import { describe, expect, it } from "vitest";

import valentine from "../contract/fixtures/valentine.json";
import * as c from "../editor/commands";
import { occasions, template } from "../registry";
import { chapterOf, openingOf } from "../project";
import { documentSchema, type Block, type StudioDocument } from "../schemas";
import {
  addPart,
  frontOf,
  greetings,
  hasInside,
  LOOKS,
  lookFor,
  looksFor,
  mainOf,
  prepare,
  tidy,
  twoLines,
  whenWords,
  whereTo,
} from "./guide";

const full = documentSchema.parse(valentine);
const who = { name: "Ben", me: "Ada" };
const bare: StudioDocument = { ...full, blocks: [], releases: [], occasion: "birthday" };
const valid = (d: StudioDocument) => documentSchema.parse(JSON.parse(JSON.stringify(d)));
const kinds = (d: StudioDocument) =>
  mainOf(d)!.block_ids.map((id) => d.blocks.find((b) => b.id === id)!.kind);

describe("starting one", () => {
  it("looks finished before anything is typed", () => {
    const d = valid(prepare(bare, who));
    expect(kinds(d)).toEqual(["hero", "letter", "final"]);
    expect(frontOf(d)?.props).toMatchObject({
      title: "Happy birthday,\nBen",
      subtitle: "With love, Ada",
    });
    expect(d.theme.opening).toBe("card");
    expect(mainOf(d)!.scenes).toHaveLength(3);
  });

  it("keeps what is already there, and changes nothing the second time", () => {
    const d = prepare(full, who);
    for (const b of full.blocks) expect(d.blocks.find((x) => x.id === b.id)?.kind).toBe(b.kind);
    expect(prepare(d, who)).toEqual(d);
  });

  it("has a look and a greeting for every occasion", () => {
    for (const o of occasions) {
      expect(template(lookFor(o.id))).toBeDefined();
      expect(new Set(looksFor(o.id)).size).toBe(LOOKS.length);
      for (const g of greetings(o.id, "Ben")) expect(g.length).toBeLessThan(60);
    }
  });
});

describe("what is inside", () => {
  it("goes before the closing words, on a page of its own", () => {
    const d = prepare(bare, who);
    const next = valid(addPart(d, mainOf(d)!.id, c.newBlock(d.theme.template_id, "gallery")));
    expect(kinds(next)).toEqual(["hero", "letter", "gallery", "final"]);
  });

  it("loses blank pages and empty days before it is sent, and nothing written", () => {
    let d = prepare(bare, who);
    d = c.addRelease(d, { date: "2020-01-01", time: "08:00", kinds: ["letter"] });
    expect(hasInside(d)).toBe(false);
    expect(whereTo(d)).toBe("inside");
    const letter = d.blocks.find(
      (b) => mainOf(d)!.block_ids.includes(b.id) && b.kind === "letter",
    )!;
    d = c.updateBlock(d, letter.id, { props: { paragraphs: ["Hello"] } } as Partial<Block>);
    const out = valid(tidy(d));
    expect(out.releases).toHaveLength(1);
    expect(kinds(out)).toEqual(["hero", "letter"]);
    expect(tidy(out)).toBe(out);
    expect(whereTo(out)).toBe("opening");
  });

  it("leaves a day they have already opened alone", () => {
    const d = c.addRelease(prepare(bare, who), {
      date: "2020-01-01",
      time: "08:00",
      kinds: ["letter"],
    });
    const opened = new Set([c.inOrder(d.releases)[0].id]);
    expect(tidy(d, opened).releases).toHaveLength(2);
  });
});

describe("a long greeting", () => {
  it("breaks near the middle, and short ones are left", () => {
    expect(twoLines("Happy 30th Birthday Sam")).toBe("Happy 30th\nBirthday Sam");
    expect(twoLines("All my love")).toBe("All my love");
    expect(twoLines("Two\nlines already here")).toBe("Two\nlines already here");
  });
});

describe("when it opens", () => {
  it("names the day, the hour and the place whose clock it goes by", () => {
    expect(whenWords("2030-03-16", "08:00", "Africa/Lagos")).toBe(
      "Saturday 16 March 2030, at 8:00 am, Lagos time",
    );
    expect(whenWords("2030-03-16", "00:00", "America/New_York")).toBe(
      "Saturday 16 March 2030, at midnight as the day begins, New York time",
    );
    expect(whenWords("2030-03-16", "19:00", "UTC")).toContain("7:00 pm, UTC");
  });
});

describe("how it opens", () => {
  it("belongs to the chapter with a front page, and survives a new look", () => {
    const d = c.updateTheme(prepare(bare, who), { opening: "gift" });
    const restyled = c.applyTemplate(d, template("atelier-candle")!);
    expect(openingOf(chapterOf(restyled, mainOf(restyled)!, []))).toBe("gift");
    const plain = c.addRelease(d, { date: "2020-01-01", time: "08:00", kinds: ["letter"] });
    expect(openingOf(chapterOf(plain, c.inOrder(plain.releases)[0], []))).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";

import archive from "../contract/fixtures/archive.json";
import valentine from "../contract/fixtures/valentine.json";
import { template } from "../registry";
import { lookOf, contrast, faintInks, readable } from "../renderer/look";
import { planOf } from "../schedule";
import { documentSchema, designSchema, type StudioDocument } from "../schemas";
import * as c from "./commands";

const dinner = documentSchema.parse(valentine);
const old = documentSchema.parse(archive);
const [note, atDinner] = dinner.releases;
const words = (d: StudioDocument) => d.blocks.map((b) => [b.id, b.props]);
const dates = (d: StudioDocument) =>
  d.releases.map((r) => [r.id, r.local_date, r.local_time, r.block_ids]);
/** Every command leaves a document the API would take. */
const sound = (d: StudioDocument) => {
  expect(documentSchema.safeParse(JSON.parse(JSON.stringify(d))).error).toBeUndefined();
  return d;
};
const last = <T>(list: T[]) => list[list.length - 1];

describe("blocks", () => {
  it("adds one in the template's own layout, to the last scene", () => {
    const b = c.newBlock("cinema", "gallery");
    expect(b.variant).toBe("film-strip");
    const d = sound(c.insertBlock(dinner, atDinner.id, b));
    const r = d.releases[1];
    expect(last(r.block_ids)).toBe(b.id);
    expect(last(last(r.scenes!).block_ids)).toBe(b.id);
  });
  it("keeps both orders in step as one moves through the scenes", () => {
    const [hero, reasons] = atDinner.block_ids;
    const d = sound(c.nudgeBlock(dinner, hero, 1));
    expect(d.releases[1].scenes!.map((s) => s.block_ids.length)).toEqual([0, 2, 1]);
    expect(d.releases[1].block_ids.slice(0, 2)).toEqual([hero, reasons]);
    expect(c.nudgeBlock(dinner, hero, -1)).toBe(dinner);
  });
  it("never leaves a timer on a scene with words to read", () => {
    const reasons = atDinner.block_ids[1];
    const d = sound(c.nudgeBlock(dinner, reasons, -1));
    expect(d.releases[1].scenes![0]).toMatchObject({ advance: "manual", dwell_ms: undefined });
  });
  it("crosses chapters only when told which", () => {
    const d = sound(c.moveBlockTo(dinner, note.block_ids[0], atDinner.id));
    expect(d.releases[0].block_ids).toEqual([]);
    expect(last(d.releases[1].block_ids)).toBe(note.block_ids[0]);
    expect(words(d)).toEqual(words(dinner));
  });
  it("copies beside the original, and takes out cleanly", () => {
    const d = sound(c.duplicateBlock(dinner, atDinner.block_ids[1]));
    expect(d.releases[1].scenes![1].block_ids).toHaveLength(2);
    expect(sound(c.removeBlock(dinner, atDinner.block_ids[1])).blocks).toHaveLength(3);
  });
});

describe("scenes", () => {
  it("wraps a plain chapter before adding a second scene", () => {
    const d = sound(c.addScene(dinner, note.id));
    expect(d.releases[0].scenes!.map((s) => s.block_ids)).toEqual([note.block_ids, []]);
  });
  it("merges one into its neighbour without losing a block", () => {
    const [first, , third] = atDinner.scenes!;
    for (const s of [first, third]) {
      const d = sound(c.mergeScene(dinner, atDinner.id, s.id));
      expect(d.releases[1].scenes).toHaveLength(2);
      expect([...d.releases[1].block_ids].sort()).toEqual([...atDinner.block_ids].sort());
    }
  });
  it("moves and copies", () => {
    const first = atDinner.scenes![0];
    const d = sound(c.nudgeScene(dinner, atDinner.id, first.id, 1));
    expect(d.releases[1].block_ids[1]).toBe(atDinner.block_ids[0]);
    expect(sound(c.duplicateScene(dinner, atDinner.id, first.id)).blocks).toHaveLength(5);
  });
});

describe("dates", () => {
  it("moves the worked example a day, keeping each chapter's hour", () => {
    const d = sound(c.rebase(dinner, "2027-02-15", "Africa/Lagos", "19:00"));
    expect(d.releases.map((r) => [r.local_date, r.local_time])).toEqual([
      ["2027-02-08", "08:00"],
      ["2027-02-15", "19:00"],
    ]);
  });
  it("lets the finale's chapter follow a new time, and only it", () => {
    const d = c.rebase(dinner, "2027-02-14", "Africa/Lagos", "20:30");
    expect(d.releases.map((r) => r.local_time)).toEqual(["08:00", "20:30"]);
  });
  it("widens a window nobody can see, and never one they can", () => {
    const early = { date: "2027-01-31", time: "08:00" };
    expect(c.addRelease(dinner, early).countdown_days).toBe(14);
    const shown = { ...dinner, discovery: { mode: "countdown" as const } };
    expect(c.addRelease(shown, early).countdown_days).toBe(7);
  });
  it("adds only the days asked for, and none twice", () => {
    const d = sound(c.addDays(dinner, ["2027-02-07", "2027-02-10"], "08:00", "memory"));
    expect(d.releases).toHaveLength(3);
  });
  it("can end at the last chapter", () => {
    const longer = c.updateRelease(dinner, atDinner.id, { local_time: "17:00" });
    const plan = planOf(c.endAtLastChapter(longer));
    expect(plan.finalAt).toBe(Date.parse(plan.releases.at(-1)!.opens_at));
  });
  it("takes a chapter's blocks with it", () => {
    const d = sound(c.removeRelease(dinner, atDinner.id));
    expect(d.blocks.map((b) => b.id)).toEqual(note.block_ids);
    expect(c.releaseHasWords(dinner, note.id)).toBe(true);
  });
});

describe("looks", () => {
  it("changes template without touching a word, an ID or a date", () => {
    let d = dinner;
    for (const id of [
      "cinema",
      "botanical",
      "creative",
      "minimalist",
      "memory-book",
      "editorial",
    ]) {
      d = sound(c.applyTemplate(d, template(id)!));
      expect(d.theme.template_id).toBe(id);
      expect(words(d)).toEqual(words(dinner));
      expect(dates(d)).toEqual(dates(dinner));
      expect(planOf(d)).toEqual(planOf(dinner));
    }
  });
  it("moves a block to the new default layout unless one was picked", () => {
    const d = c.applyTemplate(dinner, template("cinema")!);
    const variant = (kind: string) => d.blocks.find((b) => b.kind === kind)!.variant;
    expect(variant("reasons")).toBe("sequential"); // was editorial's own "list"
    expect(variant("hero")).toBe("type-first"); // picked by hand
  });
  it("drops hand-set colours when a palette is picked", () => {
    const own = c.setColors(dinner, {
      paper: "#ffffff",
      ink: "#000000",
      muted: "#333333",
      accent: "#aa0000",
    });
    expect(lookOf(own.theme).colors.paper).toBe("#ffffff");
    const d = c.updateTheme(own, { palette_id: "sea-mist" });
    expect(lookOf(d.theme).colors.paper).toBe("#e9f0f1");
  });
  it("inherits down to the block, and gives back one field at a time", () => {
    const a = c.changeLook({ scale: "small", align: "end" }, { scale: undefined });
    expect(a).toEqual({ align: "end" });
    expect(c.changeLook(a, { align: undefined })).toBeUndefined();
    const d = c.clearOverrides(dinner);
    expect(c.overrides(dinner)).toBe(1);
    expect(c.overrides(d)).toBe(0);
    expect(words(d)).toEqual(words(dinner));
  });
  it("ships only palettes that can be read, and can repair one that can't", async () => {
    const { palettes } = await import("../registry");
    for (const p of palettes) expect([p.id, faintInks(p.colors)]).toEqual([p.id, []]);
    const faint = { paper: "#ffffff", ink: "#eeeeee", muted: "#dddddd", accent: "#aa0000" };
    expect(faintInks(faint)).toEqual(["ink", "muted"]);
    expect(contrast(readable(faint).ink, "#ffffff")).toBeGreaterThan(7);
    expect(readable(faint).accent).toBe("#aa0000");
  });
});

describe("designs kept for later", () => {
  const own = [
    ...dinner.blocks.flatMap((b) => [b.id, JSON.stringify(b.props)]),
    dinner.title,
    dinner.event_date,
    note.label,
    note.id,
  ];
  it("carry nothing personal", () => {
    for (const d of [
      c.styleOf(dinner),
      c.scenePatternOf(dinner, atDinner.id, atDinner.scenes![0].id)!,
      c.starterOf(dinner),
    ]) {
      const json = JSON.stringify(d);
      expect(designSchema.safeParse(JSON.parse(json)).success).toBe(true);
      for (const secret of own) expect(json).not.toContain(secret);
    }
  });
  it("restyle another occasion without moving it", () => {
    const d = sound(c.applyDesign(old, c.styleOf(dinner)));
    expect(d.theme).toEqual(dinner.theme);
    expect(words(d)).toEqual(words(old));
    expect(dates(d)).toEqual(dates(old));
  });
  it("add empty places beside what is there", () => {
    const d = sound(c.applyDesign(old, c.starterOf(dinner), old.releases[0].id));
    expect(d.releases[0].scenes).toHaveLength(5); // theirs, then the starter's four
    expect(d.blocks.slice(1).every((b) => !JSON.stringify(b.props).includes("Tonight"))).toBe(true);
  });
});

describe("a chapter they have opened", () => {
  const opened = { releases: [note], blocks: [dinner.blocks[0]] };
  it("comes back exactly as it was sent", () => {
    let d = c.updateBlock(dinner, note.block_ids[0], { props: { paragraphs: ["Changed"] } });
    d = c.updateRelease(d, note.id, { local_date: "2027-02-09" });
    expect(sound(c.pinOpened(d, opened))).toEqual(dinner);
    expect(sound(c.pinOpened(c.removeRelease(dinner, note.id), opened)).releases).toHaveLength(2);
    const taken = c.moveBlockTo(dinner, note.block_ids[0], atDinner.id);
    expect(sound(c.pinOpened(taken, opened))).toEqual(dinner);
  });
});

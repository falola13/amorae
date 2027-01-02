import { describe, expect, it } from "vitest";

import * as c from "../editor/commands";
import valentine from "../contract/fixtures/valentine.json";
import { chapterOf } from "../project";
import { template } from "../registry";
import { lookOf, over } from "../renderer/look";
import { chapterSchema, documentSchema, type Block, type StudioDocument } from "../schemas";
import { artOf } from "./collection";

const ASSET = "0f8fad5b-d9cb-469f-a165-70867728950e";
const base = (() => {
  const styled = c.applyTemplate(
    { ...documentSchema.parse(valentine), releases: [], blocks: [] },
    template("atelier-orbit")!,
  );
  const fresh = c.addRelease(styled, { date: "2030-02-14", time: "12:00" });
  return c.addAtelierPages(fresh, fresh.releases[0].id, true);
})();
const rid = base.releases[0].id;
const sid = base.releases[0].scenes![0].id;
const hero = base.blocks[0];
const withPhoto = (extra: object) => (d: StudioDocument) =>
  c.updateBlock(d, hero.id, {
    props: { ...hero.props, photo: { asset_id: ASSET, alt: "Us", ...extra } },
  } as Partial<Block>);

/** What the recipient's first page is drawn as. */
function front(d: StudioDocument) {
  const asset = {
    id: ASSET,
    state: "ready" as const,
    url: "/api/v1/studio/media/x",
    byte_count: 1,
  };
  const saved = documentSchema.parse(JSON.parse(JSON.stringify(d)));
  const chapter = chapterSchema.parse(chapterOf(saved, saved.releases[0], [asset]));
  const scene = chapter.scenes[0];
  const block = chapter.blocks.find((b) => b.id === scene.block_ids[0])!;
  const look = over(lookOf(chapter.theme), scene.appearance);
  return (
    look.atelier && artOf(look, [block], (id) => chapter.assets.find((a) => a.id === id))?.plate
  );
}

describe("Our Little Universe keeps its stars", () => {
  it.each<[string, (d: StudioDocument) => StudioDocument]>([
    ["nothing", (d) => d],
    ["another palette", (d) => c.updateTheme(d, { palette_id: "sunshine" })],
    [
      "their own colours",
      (d) =>
        c.updateThemeLook(d, {
          colors: { paper: "#ffffff", ink: "#000000", muted: "#333333", accent: "#aa0000" },
        }),
    ],
    ["smaller type", (d) => c.updateThemeLook(d, { scale: "small" })],
    ["centred", (d) => c.updateThemeLook(d, { align: "center" })],
    ["more space", (d) => c.updateThemeLook(d, { spacing: "compact" })],
    ["width", (d) => c.updateThemeLook(d, { width: "full" })],
    ["a photo frame", (d) => c.updateThemeLook(d, { frame: "film" })],
    ["decoration", (d) => c.updateThemeLook(d, { decoration_id: "linen" })],
    ["a slower pace", (d) => c.updateThemeLook(d, { duration_ms: 900 })],
    ["a pause before", (d) => c.updateThemeLook(d, { delay_ms: 300 })],
    ["other lettering", (d) => c.updateTheme(d, { heading_font: "caveat" })],
    ["no movement", (d) => c.updateTheme(d, { motion: "none" })],
    [
      "a chapter of its own colour",
      (d) => c.updateRelease(d, rid, { appearance: { palette_id: "sunshine" } }),
    ],
    ["a part of its own look", (d) => c.updateScene(d, rid, sid, { appearance: { align: "end" } })],
    [
      "a block of its own look",
      (d) => c.updateBlock(d, hero.id, { appearance: { scale: "small" } }),
    ],
    ["a page laid out as a grid", (d) => c.updateScene(d, rid, sid, { layout: "grid" })],
    ["a page that moves on by itself", (d) => c.updateScene(d, rid, sid, { advance: "timed" })],
    ["another cover layout", (d) => c.updateBlock(d, hero.id, { variant: "cover" })],
  ])("after %s", (_, edit) => {
    const drawn = front(edit(base));
    expect(drawn?.kind).toBe("cover");
    expect(drawn?.photo).toBeUndefined();
  });

  it("stays while the headline is being rewritten", () => {
    const d = c.updateBlock(base, hero.id, {
      props: { ...hero.props, title: "" },
    } as Partial<Block>);
    expect(front(d)).toMatchObject({ kind: "cover", title: "" });
  });

  it.each([
    ["a plain photo", {}],
    ["a zoomed photo", { crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } }],
    ["a photo shown whole", { fit: "contain" }],
    ["a photo with a caption", { caption: "Lagos" }],
    ["a photo nobody described", { alt: "" }],
  ])("keeps its rings round %s", (_, extra) => {
    const drawn = front(withPhoto(extra)(base));
    expect(drawn?.kind).toBe("cover");
    expect(drawn?.photo?.src).toContain("/media/x");
  });

  it("shows the part of the photo they zoomed in on", () => {
    const crop = { x: 0.1, y: 0.5, width: 0.5, height: 0.5 };
    expect(front(withPhoto({ crop })(base))?.photo?.css).toMatchObject({
      scale: "2 2",
      transformOrigin: "20% 100%",
      clipPath: "inset(50% 40% 0% 10%)",
    });
  });

  it("gives the stars back when the photo is taken off, or isn't there any more", () => {
    const on = withPhoto({})(base);
    const off = c.updateBlock(on, hero.id, { props: hero.props } as Partial<Block>);
    expect(front(off)).toEqual(front(base));
    const gone = lookOf(base.theme);
    expect(artOf(gone, [on.blocks[0]])?.plate.photo).toBeUndefined();
  });

  it("keeps the front page when something is put under it, but not a letter", () => {
    const look = lookOf(base.theme);
    const [cover, letter, final] = base.blocks;
    expect(artOf(look, [cover, letter])?.plate.kind).toBe("cover");
    expect(artOf(look, [letter, final])).toBeUndefined();
  });
});

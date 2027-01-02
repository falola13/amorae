import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { contents, isBlank, isKind, photosOf, swapPhotos, wordsOf } from "./blocks/content";
import manifest from "./contract/manifest.json";
import catalogue from "./contract/occasions.json";
import * as registry from "./registry";
import { draftSchema, documentSchema, parseWith, readerSchema, UnsupportedDesign } from "./schemas";

const API = resolve(import.meta.dirname, "../../../../api/internal/modules/studio/contract");
const OURS = resolve(import.meta.dirname, "contract");
const fixture = (name: string) =>
  JSON.parse(readFileSync(resolve(OURS, `fixtures/${name}.json`), "utf8"));

describe("the contract shared with the API", () => {
  // The web image builds from apps/web alone, so it carries its own copy.
  it.each([
    "manifest.json",
    "occasions.json",
    "atelier.json",
    "fixtures/valentine.json",
    "fixtures/birthday.json",
    "fixtures/archive.json",
  ])("%s is the API's own file", (name) => {
    const read = (root: string) => JSON.parse(readFileSync(resolve(root, name), "utf8"));
    expect(read(OURS)).toEqual(read(API));
  });

  it("names the same choices as the manifest", () => {
    expect([...registry.TEMPLATE_IDS]).toEqual(manifest.templates.map((t) => t.id));
    expect([...registry.HEADING_FONTS]).toEqual(manifest.heading_fonts);
    expect([...registry.BODY_FONTS]).toEqual(manifest.body_fonts);
    expect([...registry.MOTIONS]).toEqual(manifest.motions);
    expect([...registry.INTENSITIES]).toEqual(manifest.intensities);
    expect([...registry.SCALES]).toEqual(manifest.scales);
    expect([...registry.SPACINGS]).toEqual(manifest.spacings);
    expect([...registry.WIDTHS]).toEqual(manifest.widths);
    expect([...registry.ALIGNS]).toEqual(manifest.aligns);
    expect([...registry.FRAMES]).toEqual(manifest.frames);
    expect([...registry.DECORATIONS]).toEqual(manifest.decorations);
    expect([...registry.LAYOUTS]).toEqual(manifest.layouts);
    expect([...registry.OPENINGS]).toEqual(manifest.openings);
    for (const [part, choices] of Object.entries(manifest.card))
      expect([...registry.CARD[part as keyof typeof registry.CARD]]).toEqual(
        choices.map((c) => c.id),
      );
    expect(Object.keys(registry.CARD)).toEqual(Object.keys(manifest.card));
    expect([...registry.REACTIONS]).toEqual(manifest.reactions);
    expect(registry.PRESENTATION_VERSION).toBe(manifest.presentation_version);
    expect(registry.SCHEMA_VERSION).toBe(manifest.schema_version);
  });

  it("defines every kind of block once, and no others", () => {
    expect(Object.keys(contents).sort()).toEqual(manifest.blocks.map((b) => b.kind).sort());
    for (const [kind, c] of Object.entries(contents)) {
      expect(c.kind).toBe(kind);
      expect(registry.blockEntry(kind, c.version)).toBeDefined();
      expect(c.props.safeParse(c.blank()).success).toBe(true);
      expect(isBlank({ kind: c.kind, props: c.blank() })).toBe(true);
    }
  });

  it("only offers starters made of things that exist", () => {
    for (const o of catalogue.items as registry.Occasion[]) {
      for (const t of o.template_ids) expect(registry.template(t)).toBeDefined();
      const slots = [...o.suggested_slots, ...(o.collections ?? []).flatMap((c) => c.slots)];
      for (const k of slots.flatMap((s) => s.kinds)) expect(isKind(k)).toBe(true);
    }
  });
});

describe("reading a design", () => {
  it.each(["valentine", "birthday", "archive"])("reads the %s fixture", (name) => {
    const d = parseWith(documentSchema, fixture(name));
    expect(d.blocks.length).toBeGreaterThan(0);
    expect(d.blocks.every((b) => b.version === 1)).toBe(true);
  });

  it("refuses a newer design instead of dropping what it can't read", () => {
    const d = fixture("valentine");
    d.blocks[0].version = 2;
    expect(() => parseWith(documentSchema, d)).toThrow(UnsupportedDesign);
    expect(() => parseWith(documentSchema, { ...fixture("valentine"), schema_version: 2 })).toThrow(
      UnsupportedDesign,
    );
    const kind = fixture("valentine");
    kind.blocks[0].kind = "hologram";
    expect(() => parseWith(documentSchema, kind)).toThrow(UnsupportedDesign);
  });

  it.each([
    ["an unknown property", (d: ReturnType<typeof fixture>) => (d.blocks[0].props.html = "<b>")],
    ["an undeclared field", (d: ReturnType<typeof fixture>) => (d.script = "x")],
    ["a block in two places", (d) => d.releases[1].block_ids.push(d.blocks[0].id)],
    ["a block that isn't there", (d) => (d.releases[0].block_ids = [crypto.randomUUID()])],
    ["a shared ID", (d) => (d.blocks[1].id = d.blocks[0].id)],
    ["scenes out of step", (d) => d.releases[1].scenes.reverse()],
    [
      "a colour that is CSS",
      (d) =>
        (d.releases[0].appearance = {
          palette_id: "x",
          colors: {
            paper: "url(x)",
            ink: "#000000",
            muted: "#000000",
            accent: "#000000",
          },
        }),
    ],
    ["a date that isn't real", (d) => (d.event_date = "2027-02-30")],
  ] as [string, (d: ReturnType<typeof fixture>) => unknown][])("refuses %s", (_, spoil) => {
    const d = fixture("valentine");
    spoil(d);
    expect(documentSchema.safeParse(d).success).toBe(false);
  });

  it("keeps a delivered chapter readable around a block it can't draw", () => {
    const d = fixture("valentine");
    const reader = readerSchema.parse({
      id: crypto.randomUUID(),
      server_now: "2027-02-14T18:00:00Z",
      stage: "final",
      chapters: [
        {
          id: d.releases[0].id,
          opens_at: "2027-02-07T07:00:00Z",
          label: "A note first",
          theme: d.theme,
          presentation_version: 1,
          scenes: [],
          blocks: [d.blocks[0], { ...d.blocks[1], kind: "hologram" }],
          assets: [],
          opened: false,
        },
      ],
    });
    expect(reader.chapters[0].blocks.map((b) => b.kind)).toEqual(["letter", "unreadable"]);
  });

  it("will not show a photograph from anywhere but this app", () => {
    const asset = { id: crypto.randomUUID(), kind: "image", width: 1, height: 1 };
    const chapter = (url: string) => ({
      id: crypto.randomUUID(),
      opens_at: "2027-02-07T07:00:00Z",
      label: "",
      theme: fixture("valentine").theme,
      scenes: [],
      blocks: [],
      assets: [{ ...asset, url }],
      opened: false,
    });
    const read = (url: string) =>
      readerSchema.safeParse({
        id: crypto.randomUUID(),
        server_now: "2027-02-14T18:00:00Z",
        stage: "final",
        chapters: [chapter(url)],
      }).success;
    expect(read("/api/v1/studio/media/a/b")).toBe(true);
    expect(read("https://elsewhere.example/a.jpg")).toBe(false);
  });

  it("reads a draft nothing has opened from", () => {
    const id = crypto.randomUUID();
    const draft = draftSchema.parse({
      id,
      recipient_id: id,
      revision: 1,
      document: fixture("valentine"),
      state: "draft",
      updated_at: "2027-01-01T00:00:00Z",
      published_revision: null,
      unpublished_changes: false,
      opened: { releases: null, blocks: null },
      discovered: false,
      published_schedule: [],
      reactions: {},
      server_now: "2027-01-01T00:00:00.123Z",
    });
    expect(draft.opened).toEqual({ releases: [], blocks: [] });
  });
});

describe("what a block holds", () => {
  const photo = { asset_id: crypto.randomUUID(), alt: "Us" };
  it("finds and swaps photographs wherever they sit", () => {
    const timeline = {
      kind: "timeline" as const,
      props: { items: [{ date: "2026-01-01", title: "A", body: "", photo }] },
    };
    expect(photosOf(timeline)).toEqual([photo]);
    expect(photosOf(swapPhotos(timeline, () => null))).toEqual([]);
    expect(
      photosOf(swapPhotos({ kind: "gallery", props: { photos: [photo] } }, () => null)),
    ).toEqual([]);
  });
  it("reads out every word in order", () => {
    expect(
      wordsOf({ kind: "letter", props: { heading: "Hi", paragraphs: ["One", "", "Two"] } }),
    ).toEqual(["Hi", "One", "Two"]);
  });
});

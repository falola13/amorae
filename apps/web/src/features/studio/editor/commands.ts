import { designs } from "../atelier/catalog.mjs";
import { atelierKey } from "../atelier/collection";
import { contents, isBlank, type Kind } from "../blocks/content";
import {
  blockEntry,
  isReading,
  limits,
  MADE,
  template,
  variantFor,
  type Colors,
  type Slot,
  type Template,
} from "../registry";
import { addCalendarDays, calendarDaysBetween, planOf } from "../schedule";
import type {
  Appearance,
  Block,
  Card,
  Design,
  Pattern,
  Release,
  Scene,
  StudioDocument,
  Theme,
} from "../schemas";

// Every change the editor can make, as plain functions from one design to the
// next. None of them touch what they weren't asked to: a look never moves a
// date, and a move never crosses a chapter unless it says so.

type Doc = StudioDocument;
const uid = () => crypto.randomUUID();

const moved = <T>(list: readonly T[], from: number, to: number): T[] => {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
};

const mapRelease = (d: Doc, id: string, f: (r: Release) => Release): Doc => ({
  ...d,
  releases: d.releases.map((r) => (r.id === id ? f(r) : r)),
});

/** A chapter's order is written twice; both are always written together. */
const withScenes = (r: Release, scenes: Scene[] | undefined): Release => ({
  ...r,
  scenes: scenes?.length ? scenes : undefined,
  block_ids: scenes?.length ? scenes.flatMap((s) => s.block_ids) : r.block_ids,
});

const withOrder = (r: Release, block_ids: string[]): Release => ({ ...r, block_ids });

/** A scene set to move on by itself can't hold words to read. */
const settleTimer = (d: Doc, s: Scene): Scene => {
  if (s.advance !== "timed") return s;
  const reading = s.block_ids.some((id) =>
    isReading(d.blocks.find((b) => b.id === id)?.kind ?? ""),
  );
  return reading ? { ...s, advance: "manual", dwell_ms: undefined } : s;
};

const settleTimers = (d: Doc): Doc => ({
  ...d,
  releases: d.releases.map((r) =>
    r.scenes?.some((s) => settleTimer(d, s) !== s)
      ? { ...r, scenes: r.scenes.map((s) => settleTimer(d, s)) }
      : r,
  ),
});

// --- finding things ---

export const releaseOf = (d: Doc, blockId: string) =>
  d.releases.find((r) => r.block_ids.includes(blockId));
export const sceneOf = (r: Release, blockId: string) =>
  r.scenes?.find((s) => s.block_ids.includes(blockId));

// --- blocks ---

export function newBlock(templateId: string, kind: Kind): Block {
  const c = contents[kind];
  const variant = variantFor(templateId, kind) ?? blockEntry(kind)?.variants[0] ?? "";
  return { id: uid(), kind, version: c.version, variant, props: c.blank() } as Block;
}

/** Puts a block into a chapter: in `scene`, or its last one. */
export function insertBlock(d: Doc, releaseId: string, block: Block, sceneId?: string): Doc {
  const next = mapRelease({ ...d, blocks: [...d.blocks, block] }, releaseId, (r) => {
    if (!r.scenes?.length) return withOrder(r, [...r.block_ids, block.id]);
    const into = r.scenes.some((s) => s.id === sceneId) ? sceneId : r.scenes.at(-1)?.id;
    return withScenes(
      r,
      r.scenes.map((s) => (s.id === into ? { ...s, block_ids: [...s.block_ids, block.id] } : s)),
    );
  });
  return settleTimers(next);
}

export function updateBlock(d: Doc, id: string, change: Partial<Omit<Block, "id" | "kind">>): Doc {
  return {
    ...d,
    blocks: d.blocks.map((b) => (b.id === id ? ({ ...b, ...change } as Block) : b)),
  };
}

const withoutBlock = (r: Release, id: string): Release =>
  r.scenes?.length
    ? withScenes(
        r,
        r.scenes.map((s) => ({ ...s, block_ids: s.block_ids.filter((b) => b !== id) })),
      )
    : withOrder(
        r,
        r.block_ids.filter((b) => b !== id),
      );

export const removeBlock = (d: Doc, id: string): Doc => ({
  ...d,
  blocks: d.blocks.filter((b) => b.id !== id),
  releases: d.releases.map((r) => (r.block_ids.includes(id) ? withoutBlock(r, id) : r)),
});

const after = (ids: string[], id: string, added: string) =>
  ids.flatMap((b) => (b === id ? [b, added] : [b]));

export function duplicateBlock(d: Doc, id: string, copyId = uid()): Doc {
  const block = d.blocks.find((b) => b.id === id);
  const release = releaseOf(d, id);
  if (!block || !release) return d;
  return mapRelease({ ...d, blocks: [...d.blocks, { ...block, id: copyId }] }, release.id, (r) =>
    r.scenes?.length
      ? withScenes(
          r,
          r.scenes.map((s) => ({ ...s, block_ids: after(s.block_ids, id, copyId) })),
        )
      : withOrder(r, after(r.block_ids, id, copyId)),
  );
}

/** One place up or down its chapter, stepping into the next scene at an edge. */
export function nudgeBlock(d: Doc, id: string, by: 1 | -1): Doc {
  const release = releaseOf(d, id);
  if (!release) return d;
  if (!release.scenes?.length) {
    const at = release.block_ids.indexOf(id);
    if (at + by < 0 || at + by >= release.block_ids.length) return d;
    return mapRelease(d, release.id, (r) => withOrder(r, moved(r.block_ids, at, at + by)));
  }
  const scenes = release.scenes;
  const i = scenes.findIndex((s) => s.block_ids.includes(id));
  const at = scenes[i].block_ids.indexOf(id);
  const inside = at + by >= 0 && at + by < scenes[i].block_ids.length;
  const neighbour = scenes[i + by];
  if (!inside && !neighbour) return d;
  return settleTimers(
    mapRelease(d, release.id, (r) =>
      withScenes(
        r,
        scenes.map((s, j) => {
          if (j === i)
            return {
              ...s,
              block_ids: inside
                ? moved(s.block_ids, at, at + by)
                : s.block_ids.filter((b) => b !== id),
            };
          if (!inside && j === i + by)
            return { ...s, block_ids: by > 0 ? [id, ...s.block_ids] : [...s.block_ids, id] };
          return s;
        }),
      ),
    ),
  );
}

/** To the end of another scene or another chapter. Crossing chapters changes
 *  when it can be read, so only an explicit choice comes here. */
export function moveBlockTo(d: Doc, id: string, releaseId: string, sceneId?: string): Doc {
  const block = d.blocks.find((b) => b.id === id);
  if (!block || !d.releases.some((r) => r.id === releaseId)) return d;
  const out = insertBlock(removeBlock(d, id), releaseId, block, sceneId);
  // The library's own order means nothing, so leave it as it was.
  return { ...out, blocks: d.blocks };
}

/** The same blocks of a chapter with no scenes, in a new order. */
export function reorderBlocks(d: Doc, releaseId: string, ids: string[]): Doc {
  return mapRelease(d, releaseId, (r) => {
    if (r.scenes?.length || ids.length !== r.block_ids.length) return r;
    return ids.every((id) => r.block_ids.includes(id)) ? withOrder(r, ids) : r;
  });
}

// --- scenes ---

const freshScene = (block_ids: string[] = []): Scene => ({
  id: uid(),
  block_ids,
  layout: "stack",
  advance: "manual",
});

/** The first scene takes everything already in the chapter; then an empty one. */
export const addScene = (d: Doc, releaseId: string, id = uid()): Doc =>
  mapRelease(d, releaseId, (r) =>
    withScenes(r, [
      ...(r.scenes?.length ? r.scenes : r.block_ids.length ? [freshScene(r.block_ids)] : []),
      { ...freshScene(), id },
    ]),
  );

/** Makes the chapter's one plain page a scene, so it can be given a layout. */
export const ensureScenes = (d: Doc, releaseId: string): Doc =>
  mapRelease(d, releaseId, (r) =>
    r.scenes?.length ? r : withScenes(r, [freshScene(r.block_ids)]),
  );

export const updateScene = (
  d: Doc,
  releaseId: string,
  sceneId: string,
  change: Partial<Omit<Scene, "id" | "block_ids">>,
): Doc =>
  mapRelease(d, releaseId, (r) => ({
    ...r,
    scenes: r.scenes?.map((s) => (s.id === sceneId ? { ...s, ...change } : s)),
  }));

/** Its blocks join the scene before it (or after, for the first). */
export const mergeScene = (d: Doc, releaseId: string, sceneId: string): Doc =>
  settleTimers(
    mapRelease(d, releaseId, (r) => {
      const scenes = r.scenes ?? [];
      const at = scenes.findIndex((s) => s.id === sceneId);
      if (at < 0) return r;
      if (scenes.length === 1) return { ...r, scenes: undefined };
      const into = at === 0 ? 1 : at - 1;
      const ids = scenes[at].block_ids;
      return withScenes(
        r,
        scenes
          .map((s, i) =>
            i !== into
              ? s
              : { ...s, block_ids: at === 0 ? [...ids, ...s.block_ids] : [...s.block_ids, ...ids] },
          )
          .filter((_, i) => i !== at),
      );
    }),
  );

export const nudgeScene = (d: Doc, releaseId: string, sceneId: string, by: 1 | -1): Doc =>
  mapRelease(d, releaseId, (r) => {
    const at = r.scenes?.findIndex((s) => s.id === sceneId) ?? -1;
    if (!r.scenes || at < 0 || at + by < 0 || at + by >= r.scenes.length) return r;
    return withScenes(r, moved(r.scenes, at, at + by));
  });

export function duplicateScene(d: Doc, releaseId: string, sceneId: string): Doc {
  const scene = d.releases.find((r) => r.id === releaseId)?.scenes?.find((s) => s.id === sceneId);
  if (!scene) return d;
  const copies = scene.block_ids.flatMap((id) => {
    const b = d.blocks.find((x) => x.id === id);
    return b ? [{ ...b, id: uid() }] : [];
  });
  const copy = { ...scene, id: uid(), block_ids: copies.map((b) => b.id) };
  return mapRelease({ ...d, blocks: [...d.blocks, ...copies] }, releaseId, (r) =>
    withScenes(
      r,
      (r.scenes ?? []).flatMap((s) => (s.id === sceneId ? [s, copy] : [s])),
    ),
  );
}

// --- chapters ---

/** A chapter before the window opens widens it, while nobody can see a window. */
function widen(d: Doc): Doc {
  if (d.discovery.mode === "countdown" || d.releases.length === 0) return d;
  const first = d.releases.map((r) => r.local_date).sort()[0];
  const days = calendarDaysBetween(first, d.event_date);
  return days > d.countdown_days && days <= 365 ? { ...d, countdown_days: days } : d;
}

export function addRelease(
  d: Doc,
  at: { date: string; time: string; label?: string; kinds?: Kind[] },
  id = uid(),
): Doc {
  const blocks = (at.kinds ?? []).map((k) => newBlock(d.theme.template_id, k));
  return widen({
    ...d,
    blocks: [...d.blocks, ...blocks],
    releases: [
      ...d.releases,
      {
        id,
        label: at.label ?? "",
        local_date: at.date,
        local_time: at.time,
        block_ids: blocks.map((b) => b.id),
        notify: true,
      },
    ],
  });
}

/** A fresh set of pages for an explicitly chosen, empty draft chapter. */
export function addAtelierPages(d: Doc, releaseId: string, sample: boolean): Doc {
  const key = atelierKey(d.theme.template_id, d.theme.template_version);
  const release = d.releases.find((r) => r.id === releaseId);
  if (!key || !release || release.block_ids.length || release.scenes?.length) return d;
  if (d.blocks.length + 3 > limits.blocks) return d;

  const words = designs[key].text;
  const blocks = (["hero", "letter", "final"] as const).map((kind): Block => {
    const block = newBlock(d.theme.template_id, kind);
    if (!sample) return block;
    const clean = (value: string) => value.replace(/\r\n?/g, "\n");
    if (block.kind === "hero") {
      return {
        ...block,
        props: contents.hero.props.parse({
          title: clean(words.title),
          subtitle: clean(words.eyebrow),
        }),
      };
    }
    if (block.kind === "letter") {
      return {
        ...block,
        props: contents.letter.props.parse({
          heading: clean(words.greeting),
          paragraphs: clean(words.letter).split("\n\n"),
        }),
      };
    }
    if (block.kind === "final") {
      return { ...block, props: contents.final.props.parse({ message: clean(words.end) }) };
    }
    return block;
  });
  const scenes: Scene[] = blocks.map((block) => ({
    id: uid(),
    block_ids: [block.id],
    layout: "stack",
    advance: "manual",
  }));
  return mapRelease({ ...d, blocks: [...d.blocks, ...blocks] }, releaseId, (r) =>
    withScenes(r, scenes),
  );
}

/** One chapter for each day, skipping a moment that already has one. */
export const addDays = (d: Doc, dates: string[], time: string, kind: Kind): Doc =>
  dates.reduce(
    (out, date) =>
      out.releases.some((r) => r.local_date === date && r.local_time === time)
        ? out
        : addRelease(out, { date, time, kinds: [kind] }),
    d,
  );

/** A starter's suggested days, onto this design's own date. */
export const addSlots = (d: Doc, slots: Slot[]): Doc =>
  slots.reduce((out, s) => {
    const date = addCalendarDays(d.event_date, s.day_offset);
    const time = s.time === "target" ? d.final_local_time : s.time;
    return out.releases.some((r) => r.local_date === date && r.local_time === time)
      ? out
      : addRelease(out, { date, time, kinds: s.kinds as Kind[] });
  }, d);

export function updateRelease(
  d: Doc,
  id: string,
  change: Partial<Omit<Release, "id" | "block_ids" | "scenes">>,
): Doc {
  // A new time has its own answer to "which of the two?".
  const again =
    ("local_date" in change || "local_time" in change) && !("utc_offset_minutes" in change)
      ? { utc_offset_minutes: undefined }
      : {};
  return widen(mapRelease(d, id, (r) => ({ ...r, ...again, ...change })));
}

/** The chapter and everything in it. */
export function removeRelease(d: Doc, id: string): Doc {
  const gone = new Set(d.releases.find((r) => r.id === id)?.block_ids);
  return {
    ...d,
    blocks: d.blocks.filter((b) => !gone.has(b.id)),
    releases: d.releases.filter((r) => r.id !== id),
  };
}

export const releaseHasWords = (d: Doc, id: string) => {
  const ids = new Set(d.releases.find((r) => r.id === id)?.block_ids);
  return d.blocks.some((b) => ids.has(b.id) && !isBlank(b));
};

/** In the order they open; the editor lists them this way. */
export const inOrder = (releases: readonly Release[]): Release[] =>
  [...releases].sort((a, b) =>
    (a.local_date + a.local_time).localeCompare(b.local_date + b.local_time),
  );

// --- the calendar ---

/**
 * Moves everything to a new day. Each chapter keeps its distance from the
 * finale in calendar days and its time on the clock; one that opened with the
 * finale follows it. The API's rebase, exactly: it refuses anything else when
 * a calendar event's new time is taken.
 */
export function rebase(d: Doc, date: string, timezone: string, finalTime: string): Doc {
  const days = calendarDaysBetween(d.event_date, date);
  return {
    ...d,
    event_date: date,
    timezone,
    final_local_time: finalTime,
    final_utc_offset_minutes: undefined,
    releases: d.releases.map((r) => ({
      ...r,
      local_date: addCalendarDays(r.local_date, days),
      local_time:
        r.local_date === d.event_date && r.local_time === d.final_local_time
          ? finalTime
          : r.local_time,
      utc_offset_minutes: undefined,
    })),
  };
}

/** Makes the last chapter the final moment. */
export function endAtLastChapter(d: Doc): Doc {
  const last = planOf(d).releases.at(-1);
  if (!last) return d;
  const days = calendarDaysBetween(d.event_date, last.local_date);
  const r = d.releases.find((x) => x.id === last.release_id);
  return widen({
    ...d,
    event_date: last.local_date,
    final_local_time: last.local_time,
    final_utc_offset_minutes: r?.utc_offset_minutes,
    countdown_days: Math.min(365, Math.max(0, d.countdown_days + days)),
  });
}

// --- looks. None of these touch a word, a photograph or a date. ---

/**
 * Another template's defaults. A block still wearing the old template's layout
 * takes the new one's; a layout the creator picked stays picked.
 */
/** What was designed, apart from any words. */
export type MadeLook = { card: Card; font: Theme["heading_font"]; colors: Colors };

export function applyTemplate(d: Doc, t: Template): Doc {
  return {
    ...d,
    // Its own defaults stay with the template, where "unset" finds them.
    // How it opens was chosen apart from how it looks.
    theme: { ...(t.theme as Theme), appearance: undefined, opening: d.theme.opening },
    blocks: d.blocks.map((b) =>
      b.variant === variantFor(d.theme.template_id, b.kind)
        ? { ...b, variant: variantFor(t.id, b.kind) ?? b.variant }
        : b,
    ),
  };
}

/** Puts a card designed for them on, colours and lettering with it. */
export function applyMade(d: Doc, made: MadeLook): Doc {
  const t = template(MADE);
  if (!t) return d;
  const next = applyTemplate(d, t);
  return {
    ...next,
    theme: {
      ...next.theme,
      heading_font: made.font,
      appearance: { colors: made.colors },
      design: made.card,
    },
  };
}

/** What was designed for them, when that is the look in use. */
export function madeOf(t: Theme): MadeLook | null {
  const colors = t.appearance?.colors;
  return t.template_id === MADE && t.design && colors
    ? { card: t.design, font: t.heading_font, colors }
    : null;
}

const prune = <T extends object>(o: T): T | undefined => {
  const left = Object.entries(o).filter(([, v]) => v !== undefined);
  return left.length ? (Object.fromEntries(left) as T) : undefined;
};

/** Sets, or with `undefined` gives back, one thing a scope overrides. */
export const changeLook = (
  a: Appearance | undefined,
  change: Partial<Appearance>,
): Appearance | undefined => {
  // A palette picked by name replaces colours set by hand at the same scope.
  const drop = change.palette_id && !change.colors ? { colors: undefined } : {};
  return prune({ ...a, ...drop, ...change });
};

export const updateTheme = (d: Doc, change: Partial<Omit<Theme, "appearance">>): Doc => ({
  ...d,
  theme: {
    ...d.theme,
    ...change,
    ...(change.palette_id
      ? { appearance: changeLook(d.theme.appearance, { colors: undefined }) as Theme["appearance"] }
      : {}),
  },
});

export const updateThemeLook = (
  d: Doc,
  change: Partial<NonNullable<Theme["appearance"]>>,
): Doc => ({
  ...d,
  theme: {
    ...d.theme,
    appearance: changeLook(d.theme.appearance, change) as Theme["appearance"],
  },
});

export const setColors = (d: Doc, colors: Colors) => updateThemeLook(d, { colors });

/** How many chapters, scenes and blocks look different from the design. */
export const overrides = (d: Doc) =>
  d.blocks.filter((b) => b.appearance).length +
  d.releases.reduce(
    (n, r) => n + (r.appearance ? 1 : 0) + (r.scenes?.filter((s) => s.appearance).length ?? 0),
    0,
  );

export const clearOverrides = (d: Doc): Doc => ({
  ...d,
  blocks: d.blocks.map((b) => (b.appearance ? { ...b, appearance: undefined } : b)),
  releases: d.releases.map((r) => ({
    ...r,
    appearance: undefined,
    scenes: r.scenes?.map((s) => ({ ...s, appearance: undefined })),
  })),
});

// --- designs kept to use again ---

const patternOf = (d: Doc, s: Omit<Scene, "id">): Pattern => ({
  layout: s.layout,
  appearance: s.appearance,
  advance: s.advance,
  dwell_ms: s.dwell_ms,
  slots: s.block_ids.flatMap((id) => {
    const b = d.blocks.find((x) => x.id === id);
    return b
      ? [{ kind: b.kind, version: b.version, variant: b.variant, appearance: b.appearance }]
      : [];
  }),
});

const plainScene = (r: Release): Omit<Scene, "id"> => ({
  block_ids: r.block_ids,
  layout: "stack",
  advance: "manual",
});

/** Only how it looks. There is nowhere in a design to put a word or a date. */
export const styleOf = (d: Doc): Design => ({ kind: "style", theme: d.theme, patterns: [] });

export function scenePatternOf(d: Doc, releaseId: string, sceneId: string | null): Design | null {
  const r = d.releases.find((x) => x.id === releaseId);
  if (!r) return null;
  const s = r.scenes?.find((x) => x.id === sceneId) ?? plainScene(r);
  return { kind: "scene", theme: d.theme, patterns: [patternOf(d, s)] };
}

export const starterOf = (d: Doc): Design => ({
  kind: "starter",
  theme: d.theme,
  patterns: inOrder(d.releases).flatMap((r) =>
    (r.scenes?.length ? r.scenes : [plainScene(r)]).map((s) => patternOf(d, s)),
  ),
});

/** Copies a design's values in. A scene or a starter also adds its empty places. */
export function applyDesign(d: Doc, design: Design, releaseId?: string): Doc {
  const t = template(design.theme.template_id, design.theme.template_version);
  const themed = t ? { ...applyTemplate(d, t), theme: design.theme } : d;
  if (design.kind === "style") return themed;
  const base = design.kind === "scene" ? d : themed;
  const r = base.releases.find((x) => x.id === releaseId);
  if (!r) return base;
  const blocks: Block[] = [];
  const scenes = design.patterns.map((p): Scene => {
    const made = p.slots.flatMap((s) =>
      s.kind in contents
        ? [
            {
              ...newBlock(base.theme.template_id, s.kind as Kind),
              version: s.version,
              variant: s.variant,
              appearance: s.appearance,
            } as Block,
          ]
        : [],
    );
    blocks.push(...made);
    return {
      id: uid(),
      block_ids: made.map((b) => b.id),
      layout: p.layout,
      appearance: p.appearance,
      advance: p.advance,
      dwell_ms: p.dwell_ms,
    };
  });
  return mapRelease({ ...base, blocks: [...base.blocks, ...blocks] }, r.id, (x) =>
    withScenes(x, [
      ...(x.scenes?.length ? x.scenes : x.block_ids.length ? [freshScene(x.block_ids)] : []),
      ...scenes,
    ]),
  );
}

// --- what they have already been shown ---

/** Puts back any chapter that has opened, exactly as it was sent. */
export function pinOpened(d: Doc, opened: { releases: Release[]; blocks: Block[] }): Doc {
  if (opened.releases.length === 0) return d;
  const ids = new Set(opened.releases.map((r) => r.id));
  const theirs = new Map(opened.blocks.map((b) => [b.id, b]));
  const kept = new Set(opened.releases.flatMap((r) => r.block_ids));
  const open = d.releases
    .filter((r) => !ids.has(r.id))
    .map((r) => r.block_ids.filter((b) => kept.has(b)).reduce(withoutBlock, r));
  return {
    ...d,
    releases: [...opened.releases, ...open],
    blocks: [
      ...d.blocks.map((b) => theirs.get(b.id) ?? b),
      ...opened.blocks.filter((b) => !d.blocks.some((x) => x.id === b.id)),
    ],
  };
}

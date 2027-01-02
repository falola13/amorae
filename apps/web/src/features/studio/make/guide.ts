import { isBlank, type Kind } from "../blocks/content";
import * as c from "../editor/commands";
import type { OpeningName } from "../registry";
import type { Block, Release, Scene, StudioDocument } from "../schemas";
import { dayName, longDateYear, time12 } from "@/lib/dates";
import { zoneLabel } from "@/lib/timezones";

// What the step-by-step maker decides for someone, so that a surprise looks
// finished from the first step and every later one only makes it more theirs.

type Doc = StudioDocument;

export const STEPS = ["day", "front", "inside", "opening", "send"] as const;
export type StepName = (typeof STEPS)[number];
export const STEP_TITLES: Record<StepName, string> = {
  day: "The day",
  front: "The front",
  inside: "Inside",
  opening: "How it opens",
  send: "Check and send",
};

/** The looks offered here, each plainly different from the one beside it. */
export const LOOKS = [
  "atelier-party",
  "atelier-ribbon",
  "atelier-snap",
  "atelier-candle",
  "atelier-bloom",
  "atelier-print",
  "atelier-tide",
  "atelier-orbit",
] as const;

const FIRST_LOOK: Record<string, (typeof LOOKS)[number]> = {
  birthday: "atelier-party",
  graduation: "atelier-party",
  "new-year": "atelier-party",
  valentine: "atelier-ribbon",
  christmas: "atelier-candle",
  anniversary: "atelier-candle",
  holiday: "atelier-tide",
  milestone: "atelier-print",
  "time-capsule": "atelier-print",
  easter: "atelier-bloom",
  appreciation: "atelier-bloom",
};
export const lookFor = (occasion: string) => FIRST_LOOK[occasion] ?? "atelier-ribbon";
/** The looks with the one that suits the day first. */
export const looksFor = (occasion: string): string[] => [
  lookFor(occasion),
  ...LOOKS.filter((l) => l !== lookFor(occasion)),
];

/** Words for the front, the likeliest first. Two lines read best on a cover. */
export function greetings(occasion: string, name: string): string[] {
  switch (occasion) {
    case "birthday":
      return [`Happy birthday,\n${name}`, `It’s your day,\n${name}`, "Another year\nof you"];
    case "anniversary":
      return [`Happy anniversary,\n${name}`, "Another year\nof us", "Still you"];
    case "valentine":
      return [`Be my Valentine,\n${name}`, "All my\nlove", `For you,\n${name}`];
    case "appreciation":
      return [`Thank you,\n${name}`, "I see all\nyou do"];
    case "milestone":
      return [`You did it,\n${name}`, "Look how far\nwe’ve come"];
    case "graduation":
      return [`Well done,\n${name}`, `You did it,\n${name}`];
    case "holiday":
      return [`Pack a bag,\n${name}`, "Off we go"];
    case "christmas":
      return [`Merry Christmas,\n${name}`, "Christmas\nwith you"];
    case "new-year":
      return [`Happy New Year,\n${name}`, "Another year\nof us"];
    case "easter":
      return [`Happy Easter,\n${name}`, "He is risen"];
    case "time-capsule":
      return ["Open me\nlater", `To you, later,\n${name}`];
    default:
      return [`For you,\n${name}`, "Just because", `Thinking of you,\n${name}`];
  }
}

/** Breaks a long greeting in two near the middle, so it can be set larger. */
export function twoLines(words: string): string {
  if (words.length < 16 || words.includes("\n")) return words;
  const middle = words.length / 2;
  const gaps = [...words.matchAll(/\s+/gu)].map((m) => m.index);
  if (gaps.length === 0) return words;
  const at = gaps.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  return `${words.slice(0, at)}\n${words.slice(at).trim()}`;
}

const own = (id: string): Scene => ({
  id: crypto.randomUUID(),
  block_ids: [id],
  layout: "stack",
  advance: "manual",
});
const withScenes = (r: Release, scenes: Scene[]): Release => ({
  ...r,
  scenes,
  block_ids: scenes.flatMap((s) => s.block_ids),
});

/** The chapter with the front page: the last one, which is the day itself. */
export const mainOf = (d: Doc): Release | undefined => c.inOrder(d.releases).at(-1);

export type HeroBlock = Extract<Block, { kind: "hero" }>;
/** The front page, when there is one. */
export function frontOf(d: Doc): HeroBlock | undefined {
  const first = mainOf(d)?.block_ids[0];
  return d.blocks.find((b): b is HeroBlock => b.id === first && b.kind === "hero");
}

/**
 * Fills in what can be guessed: a front page with a greeting on it, a letter to
 * write, a page for each thing, and a way to open it. Whatever is there stays.
 */
export function prepare(d: Doc, who: { name: string; me: string }): Doc {
  let next = d;
  if (next.releases.length === 0)
    next = c.addRelease(next, { date: next.event_date, time: next.final_local_time });
  next = {
    ...next,
    releases: next.releases.map((r) =>
      r.scenes?.length || r.block_ids.length === 0 ? r : withScenes(r, r.block_ids.map(own)),
    ),
  };
  const main = mainOf(next);
  if (!main) return d;
  if (main.block_ids.length === 0) {
    const blocks = (["letter", "final"] as const).map((k) => c.newBlock(next.theme.template_id, k));
    next = {
      ...next,
      blocks: [...next.blocks, ...blocks],
      releases: next.releases.map((r) =>
        r.id === main.id
          ? withScenes(
              r,
              blocks.map((b) => own(b.id)),
            )
          : r,
      ),
    };
  }
  if (!frontOf(next)) {
    const hero = c.newBlock(next.theme.template_id, "hero");
    next = {
      ...next,
      blocks: [...next.blocks, hero],
      releases: next.releases.map((r) =>
        r.id === main.id ? withScenes(r, [own(hero.id), ...(r.scenes ?? [])]) : r,
      ),
    };
  }
  const front = frontOf(next);
  if (front && !front.props.title.trim())
    next = c.updateBlock(next, front.id, {
      props: {
        ...front.props,
        title: greetings(next.occasion, who.name)[0],
        subtitle: front.props.subtitle || `With love, ${who.me}`,
      },
    } as Partial<Block>);
  if (!next.theme.opening) next = c.updateTheme(next, { opening: "card" });
  return next;
}

/** Adds a page of its own, before the closing words when there are some. */
export function addPart(d: Doc, releaseId: string, block: Block): Doc {
  return {
    ...d,
    blocks: [...d.blocks, block],
    releases: d.releases.map((r) => {
      if (r.id !== releaseId) return r;
      const scenes = r.scenes?.length ? r.scenes : r.block_ids.map(own);
      const last = scenes.at(-1)?.block_ids[0];
      const closing = d.blocks.find((b) => b.id === last)?.kind === "final";
      const at = closing && block.kind !== "final" ? scenes.length - 1 : scenes.length;
      return withScenes(r, [...scenes.slice(0, at), own(block.id), ...scenes.slice(at)]);
    }),
  };
}

/** Takes out pages nobody wrote on, and days left with nothing in them. */
export function tidy(d: Doc, locked: ReadonlySet<string> = new Set()): Doc {
  const free = d.releases.filter((r) => !locked.has(r.id));
  const blank = new Set(
    free
      .flatMap((r) => r.block_ids)
      .filter((id) => {
        const b = d.blocks.find((x) => x.id === id);
        return b && isBlank(b);
      }),
  );
  const empty = (r: Release) => !locked.has(r.id) && r.block_ids.every((id) => blank.has(id));
  const kept = d.releases.filter((r) => !empty(r));
  if (blank.size === 0 && kept.length === d.releases.length) return d;
  return {
    ...d,
    blocks: d.blocks.filter((b) => !blank.has(b.id)),
    releases: kept.map((r) => {
      if (!r.block_ids.some((id) => blank.has(id))) return r;
      const scenes = r.scenes
        ?.map((s) => ({ ...s, block_ids: s.block_ids.filter((id) => !blank.has(id)) }))
        .filter((s) => s.block_ids.length > 0);
      return scenes?.length
        ? withScenes(r, scenes)
        : { ...r, block_ids: r.block_ids.filter((id) => !blank.has(id)) };
    }),
  };
}

/** Something inside, beyond the front page. */
export const hasInside = (d: Doc) => d.blocks.some((b) => b.kind !== "hero" && !isBlank(b));

/** Where to carry on from: the first step with something left to do. */
export function whereTo(d: Doc): StepName {
  const front = frontOf(d);
  if (!front || !front.props.title.trim()) return "front";
  return hasInside(d) ? "opening" : "inside";
}

export const TIMES = [
  { value: "00:00", label: "Midnight" },
  { value: "08:00", label: "Morning" },
  { value: "19:00", label: "Evening" },
] as const;

export const dayWords = (date: string) => `${dayName(date)} ${longDateYear(date)}`;
/** The time of day, as you would say it. Midnight is easy to take for the wrong night. */
export const hourWords = (time: string) =>
  time === "00:00" ? "midnight as the day begins" : time12(time);
/** "Lagos time", for a zone named after a place. */
export const zoneWords = (zone: string) =>
  zone.includes("/") ? `${zoneLabel(zone).split("/").at(-1)} time` : zone;
/** When it opens, with nothing left to guess. */
export const whenWords = (date: string, time: string, zone: string) =>
  `${dayWords(date)}, at ${hourWords(time)}, ${zoneWords(zone)}`;

export const OPENING_CHOICES: { id: OpeningName; name: string; about: string }[] = [
  { id: "card", name: "A card", about: "The front swings open" },
  { id: "gift", name: "A gift", about: "The ribbon comes undone" },
  { id: "letter", name: "A sealed letter", about: "The wax breaks" },
  { id: "candle", name: "A candle", about: "They blow it out" },
  { id: "print", name: "A photo", about: "It slowly appears" },
  { id: "none", name: "Straight in", about: "Nothing to open" },
];

/** What can go inside, the ones most people want first. */
export const PARTS: { kind: Kind; name: string; about: string }[] = [
  { kind: "letter", name: "A letter", about: "Say it in your own words" },
  { kind: "gallery", name: "Photos", about: "One, or a whole set" },
  { kind: "reasons", name: "Reasons I love you", about: "A list, one at a time" },
  { kind: "memory", name: "A memory", about: "Something that happened" },
  { kind: "envelope", name: "A sealed note", about: "They break the seal" },
  { kind: "gift", name: "A wrapped surprise", about: "They unwrap a message" },
  { kind: "quiz", name: "A quiz", about: "Questions about the two of you" },
  { kind: "scratch", name: "Scratch to see", about: "Words hidden under a panel" },
  { kind: "scripture", name: "A verse or prayer", about: "To read on the day" },
  { kind: "timeline", name: "Your story", about: "Dates that mattered" },
  { kind: "final", name: "Last words", about: "The last thing they read" },
];
export const partName = (kind: Kind) => PARTS.find((p) => p.kind === kind)?.name ?? "Something";

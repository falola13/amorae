import { template, type Motion } from "../registry";

// Ready-made looks found by the words people use for them. A lookup and not a
// guess by a machine: nothing that is typed here leaves the page.

type Preset = { template: string; palette?: string; motion?: Motion; words: RegExp };

const PRESETS: Preset[] = [
  {
    template: "cinema",
    words: /\b(cinema\w*|film\w*|movie\w*|dramatic|dark|night|bold opening|trailer)\b/,
  },
  {
    template: "memory-book",
    words:
      /\b(paper|vintage|scrapbook|album|nostalg\w*|memor\w*|handwritten|old|polaroid\w*|retro)\b/,
  },
  { template: "editorial", words: /\b(elegant|classy|magazine|editorial|refined|romantic)\b/ },
  { template: "minimalist", words: /\b(simple|minimal\w*|clean|quiet|plain|calm|modern)\b/ },
  {
    template: "botanical",
    words: /\b(garden|botanical|nature|floral|flowers?|green|soft|spring|leaf|leaves|fresh)\b/,
  },
  { template: "creative", words: /\b(fun|playful|bright|colou?rful|loud|party|happy|energetic)\b/ },
];
const PALETTES: [string, RegExp][] = [
  ["warm-earth", /\b(earth\w*|brown|terracotta|warm)\b/],
  ["deep-plum", /\b(plum|purple|wine|burgundy|red)\b/],
  ["sea-mist", /\b(sea|ocean|blue|beach|water)\b/],
  ["night-gold", /\b(gold\w*|black)\b/],
  ["sage-linen", /\b(sage|green)\b/],
  ["bold-clay", /\b(orange|clay)\b/],
  ["quiet-mono", /\b(white|mono\w*|grey|gray)\b/],
];

export type Suggestion = { templateId: string; paletteId?: string; motion?: Motion };

/** Up to three, best first; none when no word is one we know. */
export function suggest(feeling: string): Suggestion[] {
  const text = feeling.toLowerCase();
  const paletteId = PALETTES.find(([, words]) => words.test(text))?.[0];
  const motion: Motion | undefined = /\b(still|no motion|no animation)\b/.test(text)
    ? "none"
    : /\b(slow|slowly)\b/.test(text)
      ? "cinematic-zoom"
      : undefined;
  const count = (w: RegExp) => text.match(new RegExp(w.source, "g"))?.length ?? 0;
  const found = PRESETS.map((p) => ({ p, n: count(p.words) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((x) => x.p.template);
  const ids = found.length ? found : paletteId || motion ? ["editorial"] : [];
  return ids.map((id) => ({
    templateId: id,
    paletteId: paletteId === template(id)?.theme.palette_id ? undefined : paletteId,
    motion,
  }));
}

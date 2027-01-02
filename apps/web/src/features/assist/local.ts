import { suggest } from "@/features/studio/editor/suggest";
import { CUSTOM_OCCASION } from "@/features/studio/registry";
import { addCalendarDays } from "@/features/studio/schedule";
import type { Idea } from "./api";

// The helper without a helper: the words people use, looked up on the phone.
// It knows much less than a model, and nothing that is typed leaves the page.

const OCCASIONS: [string, RegExp][] = [
  ["birthday", /\bbirthdays?\b/],
  ["valentine", /\bvalentine/],
  ["anniversary", /\banniversar/],
  ["christmas", /\b(christmas|xmas)\b/],
  ["new-year", /\bnew year/],
  ["easter", /\beaster\b/],
  ["graduation", /\bgraduat/],
  ["time-capsule", /\btime capsule\b/],
  ["appreciation", /\b(thank|thanks|appreciat)/],
  ["just-because", /\b(just because|for no reason)\b/],
];
const RUNS: [string, string, RegExp][] = [
  ["valentine", "valentine-week", /\b(week|daily|(each|every) day)\b/],
  ["christmas", "twelve-days", /\b(twelve|12|daily|(each|every) day)\b/],
];
const MADE =
  /\b(surprise|letters?|notes?|photos?|pictures?|countdown|poem|quiz|reasons|slideshow|time capsule)\b/;
// Something to go to, whatever day it is on.
const OUTING =
  /\b(dinner|lunch|breakfast|brunch|restaurant|trip|travel|visit|movies?|cinema|party|picnic|walk|flight|hotel|meet|book a|church|concert)\b/;

export function localIdea(line: string, today: string, canMake: boolean): Idea {
  const text = line.toLowerCase().replace(/’/g, "'");
  const occasion = OCCASIONS.find(([, words]) => words.test(text))?.[0];
  const surprise = canMake && (MADE.test(text) || (occasion !== undefined && !OUTING.test(text)));
  const idea: Idea = {
    kind: surprise ? "surprise" : "plan",
    title: titleFrom(line),
    occasion: "",
    run: "",
    style: "",
    date: /\btomorrow\b/.test(text)
      ? addCalendarDays(today, 1)
      : /\b(today|tonight)\b/.test(text)
        ? today
        : "",
    start_time: "",
    location: "",
  };
  if (!surprise) return idea;
  return {
    ...idea,
    occasion: occasion ?? CUSTOM_OCCASION,
    run: RUNS.find(([of, , words]) => of === occasion && words.test(text))?.[1] ?? "",
    style: suggest(line)[0]?.templateId ?? "",
  };
}

/** The line itself, as a name: the form is there to make it better. */
function titleFrom(line: string): string {
  const text = line
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "");
  const short = text.length > 80 ? text.slice(0, 80).replace(/\s+\S*$/, "") : text;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

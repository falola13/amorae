import type { PrayerIdea, PrayerPoint } from "@/lib/api/types";
import { lookupScripture, type LookupResult } from "./scripture";

/** How long "Ask for something different" may be. The API refuses more. */
export const MAX_REQUEST = 200;

/** Which ideas start ticked: all of them, but never more than there is room for. */
export function defaultTicked(count: number, room: number): Set<number> {
  const n = Math.max(0, Math.min(count, room));
  return new Set(Array.from({ length: n }, (_, i) => i));
}

/** Flips one idea. Ticking is refused once the room is used up; unticking always works. */
export function toggleTick(ticked: Set<number>, index: number, room: number): Set<number> {
  const next = new Set(ticked);
  if (next.has(index)) next.delete(index);
  else if (next.size < Math.max(0, room)) next.add(index);
  return next;
}

/** The primary button's words. */
export const addLabel = (n: number): string =>
  n === 0 ? "Add prayers" : n === 1 ? "Add 1 prayer" : `Add ${n} prayers`;

/** The line under the list when the week has little room. */
export function roomLine(room: number): string | null {
  if (room <= 0) return "This week is full.";
  if (room < 5)
    return room === 1
      ? "There’s room for 1 more this week."
      : `There’s room for ${room} more this week.`;
  return null;
}

/**
 * Looks up each ticked idea's verse, all at once. A failure (or a throw) for one gives null for
 * that one, so the prayer is still added, just without the verse.
 */
export async function resolveVerses(
  ideas: PrayerIdea[],
  lookup: (ref: string) => Promise<LookupResult> = lookupScripture,
): Promise<(LookupResult | null)[]> {
  return Promise.all(
    ideas.map(async (idea) => {
      const ref = idea.scripture.trim();
      if (!ref) return null;
      try {
        return await lookup(ref);
      } catch {
        return null;
      }
    }),
  );
}

/**
 * Turns the ticked ideas into points to append after `existing`. New points have no id, so the
 * server creates them. A verse that could not be found drops the reference too: a reference
 * with no words would look like something the person typed and forgot.
 */
export function buildPoints(
  ideas: PrayerIdea[],
  verses: (LookupResult | null)[],
  existing: number,
): PrayerPoint[] {
  return ideas.map((idea, i) => {
    const found = verses[i];
    const ok = found?.ok ? found.scripture : null;
    return {
      id: "",
      title: idea.title.trim(),
      text: idea.text.trim(),
      scripture: ok ? ok.reference : undefined,
      verse: ok?.text || undefined,
      position: existing + i,
      weekdays: [],
    };
  });
}

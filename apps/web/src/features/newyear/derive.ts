import type { NewYear } from "@/lib/api/types";
import { weekdayDate } from "@/lib/dates";

const WRITE_FROM = 26;
const WRITE_UNTIL = 14;

/**
 * Whether today falls in the days New Year letters are written and opened in:
 * from 26 December to 14 January. The server decides; this only saves asking
 * it for the rest of the year.
 */
export function inLetterSeason(todayIso: string): boolean {
  const month = Number(todayIso.slice(5, 7));
  const day = Number(todayIso.slice(8, 10));
  return (month === 12 && day >= WRITE_FROM) || (month === 1 && day <= WRITE_UNTIL);
}

/** "tomorrow" the day before, otherwise "Friday 1 January". */
export const opensWhen = (season: { opens_on: string; days_until: number }) =>
  season.days_until === 1 ? "tomorrow" : weekdayDate(season.opens_on);

export interface LetterCard {
  icon: "letter" | "pencil";
  title: string;
  sub: string;
  /** Straight to the page it is written on when there is nothing yet to look at. */
  write: boolean;
}

/**
 * The one line Home says about the letters, or null when there is nothing to
 * say. `read` is whether this phone has already opened the other's letter.
 */
export function letterCard(
  n: NewYear | undefined,
  partner: string,
  read: boolean,
): LetterCard | null {
  const s = n?.season;
  if (!n || !s) return null;
  const open = s.days_until === 0;
  if (!open) {
    const when = opensWhen(s);
    if (!n.mine)
      return {
        icon: "pencil",
        title: `Write ${partner} a letter for ${s.year}`,
        sub: n.theirs_sealed
          ? `${partner} has written yours. Both open ${when}.`
          : `It stays sealed until ${when}.`,
        write: true,
      };
    return {
      icon: "letter",
      title: n.theirs_sealed ? `Two letters for ${s.year}` : `Your letter for ${s.year}`,
      sub: n.theirs_sealed
        ? `Sealed until ${when}.`
        : `Sealed until ${when}. ${partner} hasn’t written one yet.`,
      write: false,
    };
  }
  if (n.theirs)
    return {
      icon: "letter",
      title: !read
        ? `${partner}’s letter for ${s.year} is open`
        : n.mine
          ? `Your letters for ${s.year}`
          : `${partner}’s letter for ${s.year}`,
      sub: !n.mine
        ? `You can still write ${partner} one.`
        : read
          ? "Yours to read whenever you like."
          : `${partner} can read yours too.`,
      write: false,
    };
  if (!n.mine)
    return {
      icon: "pencil",
      title: `Write ${partner} a letter for ${s.year}`,
      sub: "They can read it as soon as you keep it.",
      write: true,
    };
  return {
    icon: "letter",
    title: `Your letter for ${s.year}`,
    sub: `${partner} can read it now.`,
    write: false,
  };
}

/** Whether Our story has anything to lead to: a season under way, or letters kept. */
export const hasLetters = (n: NewYear | undefined) => !!n && (!!n.season || n.past.length > 0);

const seenKey = (letterId: string) => `amorae:newyear:read:${letterId}`;

/** Whether this phone has opened that letter. Best effort: private mode says no. */
export function letterRead(letterId: string | undefined): boolean {
  if (!letterId) return false;
  try {
    return window.localStorage.getItem(seenKey(letterId)) === "1";
  } catch {
    return false;
  }
}

export function markLetterRead(letterId: string) {
  try {
    window.localStorage.setItem(seenKey(letterId), "1");
  } catch {
    // Nothing to do: the card simply says it is open again.
  }
}

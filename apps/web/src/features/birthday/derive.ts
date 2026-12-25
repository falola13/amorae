import { whenLabel } from "@/features/anniversary/derive";
import type { BirthdayDay, Birthdays } from "@/lib/api/types";
import { dayName, weekdayDate } from "@/lib/dates";

/** Whose birthday today is, from where I stand. Mine first: on the rare day
 *  both fall together, the screen is mine and theirs is still a tap away. */
export function birthdayToday(b: Birthdays | undefined): "mine" | "partner" | null {
  if (b?.mine?.days_until === 0) return "mine";
  if (b?.partner?.days_until === 0) return "partner";
  return null;
}

/**
 * The writer's card on Home in the days before the partner's birthday.
 * Only ever built from the partner's day, never from mine: the person whose
 * birthday it is must see no sign of a letter until it opens. Null outside
 * the writing window and on the day itself.
 */
export function letterCard(
  partner: BirthdayDay | null | undefined,
): { title: string; sub: string } | null {
  if (!partner || partner.days_until <= 0 || !partner.writable) return null;
  const title = `${partner.first_name}’s birthday is ${whenLabel(partner.days_until)}`;
  const sub = partner.letter
    ? `Your letter is sealed until ${partner.days_until === 1 ? "tomorrow" : dayName(partner.on)} · tap to change it`
    : "Write a letter that opens on the day";
  return { title, sub };
}

/**
 * The partner's day as the birthday person will see it on the morning, for
 * the writer's preview: today, with the writer's own letter opened, and no
 * year yet (the server only counts it on the day).
 */
export function previewOf(partner: BirthdayDay): BirthdayDay {
  return { ...partner, days_until: 0, writable: false, letter_sealed: false, year: null };
}

/** When the letter-writing opens, said plainly: "Monday 14 June". */
export const writableFromLabel = (d: BirthdayDay) => weekdayDate(d.writable_from);

const ONES = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 31 → "Thirty-one": an age is set in words, like a line in a printed card.
 *  Past the words it knows (100 and up) it falls back to the figure. */
export function ageWords(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  const words = n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
  return words[0].toUpperCase() + words.slice(1);
}

/* Each device plays the opening once per birthday, and only for the person
   whose birthday it is. Keyed by person as well as date, so a shared tablet
   still plays it for each of them. */
const seenKey = (personId: string, on: string) => `amorae.birthday.opened.${personId}.${on}`;

export function openingSeen(personId: string, on: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(personId, on)) === "1";
  } catch {
    return false;
  }
}

export function markOpeningSeen(personId: string, on: string) {
  try {
    window.localStorage.setItem(seenKey(personId, on), "1");
  } catch {
    // Private mode: it plays again next time, which is no harm on this day.
  }
}

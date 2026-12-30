import type {
  YearAnswered,
  YearBook,
  YearCounts,
  YearEntry,
  YearFirst,
  YearNote,
  YearPhoto,
  YearQuestion,
} from "@/lib/api/types";

/* The story of a year is a short run of pages, built here from the book so
   that what is shown, and in what order, can be read and tested in one
   place. The screens only draw them. */

/** One row of the year in numbers. */
export interface NumberRow {
  key: keyof YearCounts;
  value: number;
  label: string;
}

export type YearPage = { id: string; month: number | null } & (
  | { kind: "cover" }
  | { kind: "days"; days: number; busiest: number | null; first: YearFirst | null }
  | { kind: "question"; question: YearQuestion }
  | { kind: "note"; note: YearNote }
  | { kind: "journal"; entry: YearEntry }
  | { kind: "answered"; prayer: YearAnswered }
  | { kind: "photos"; photos: YearPhoto[] }
  | { kind: "numbers"; rows: NumberRow[] }
  | { kind: "end" }
);

/** A date's month, 0 for January. */
export const monthOf = (iso: string) => Number(iso.slice(5, 7)) - 1;

/** How each count reads, singular and plural, in the order they are shown. */
const NUMBERS: [keyof YearCounts, string, string][] = [
  ["questions", "question answered together", "questions answered together"],
  ["spot_on", "guess that was spot on", "guesses that were spot on"],
  ["prayed", "prayer prayed", "prayers prayed"],
  ["answered", "prayer answered", "prayers answered"],
  ["requests", "time one of you prayed for the other", "times one of you prayed for the other"],
  ["notes", "note of thanks", "notes of thanks"],
  ["journal", "page in the journal", "pages in the journal"],
  ["memories", "memory kept", "memories kept"],
  ["plans", "plan kept", "plans kept"],
  ["challenges", "challenge finished", "challenges finished"],
  ["goals", "goal reached", "goals reached"],
];

/** The counts worth a row: those that are not nothing. */
export function numberRows(counts: YearCounts): NumberRow[] {
  return NUMBERS.filter(([key]) => counts[key] > 0).map(([key, one, many]) => ({
    key,
    value: counts[key],
    label: counts[key] === 1 ? one : many,
  }));
}

/**
 * The pages of one year, in the order they are read: the cover, the year in
 * one number, then their own lines in the order they were written, so the
 * story walks from January to December, then the photographs, the numbers,
 * and the last page. A part of the year with nothing in it has no page.
 */
export function yearPages(book: YearBook): YearPage[] {
  const lines: { on: string; page: YearPage }[] = [
    ...book.questions.map((question) => ({
      on: question.asked_on,
      page: {
        kind: "question" as const,
        id: `q-${question.asked_on}`,
        month: monthOf(question.asked_on),
        question,
      },
    })),
    ...book.notes.map((note) => ({
      on: note.date,
      page: {
        kind: "note" as const,
        id: `n-${note.id}`,
        month: monthOf(note.date),
        note,
      },
    })),
    ...book.journal.map((entry) => ({
      on: entry.date,
      page: {
        kind: "journal" as const,
        id: `j-${entry.id}`,
        month: monthOf(entry.date),
        entry,
      },
    })),
    ...book.answered.map((prayer) => ({
      on: prayer.on,
      page: {
        kind: "answered" as const,
        id: `a-${prayer.id}`,
        month: monthOf(prayer.on),
        prayer,
      },
    })),
  ];
  // Stable: two lines of one day stay in the order given above.
  lines.sort((a, b) => a.on.localeCompare(b.on));

  const pages: YearPage[] = [{ kind: "cover", id: "cover", month: null }];
  if (book.counts.days > 0) {
    const busiest = book.busiest ? monthOf(`${book.busiest.month}-01`) : null;
    pages.push({
      kind: "days",
      id: "days",
      month: busiest,
      days: book.counts.days,
      busiest,
      first: book.first,
    });
  }
  pages.push(...lines.map((line) => line.page));
  if (book.photos.length > 0) {
    pages.push({ kind: "photos", id: "photos", month: null, photos: book.photos });
  }
  const rows = numberRows(book.counts);
  if (rows.length > 0) pages.push({ kind: "numbers", id: "numbers", month: null, rows });
  pages.push({ kind: "end", id: "end", month: null });
  return pages;
}

/**
 * The year's pulse: for each month, January first, how full it was, from 0
 * to 1 against the fullest. A month with nothing in it is 0.
 */
export function pulse(book: Pick<YearBook, "months">): number[] {
  const days = Array.from({ length: 12 }, () => 0);
  for (const m of book.months) {
    const i = monthOf(`${m.month}-01`);
    if (i >= 0 && i < 12) days[i] = m.days;
  }
  const most = Math.max(1, ...days);
  return days.map((d) => d / most);
}

/** How many days of the year are left after `todayIso`, or 0 once it is over. */
export function daysLeft(book: Pick<YearBook, "to" | "over">, todayIso: string): number {
  if (book.over || todayIso >= book.to) return 0;
  const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((day(book.to) - day(todayIso)) / 86_400_000);
}

/** The last day the year's card stays on Home, in the January after it. */
const CARD_UNTIL = 14;

/**
 * Which year's card may be on Home today: the year itself in its last week,
 * the one just gone in the first two weeks of January, and none otherwise.
 */
export function cardYear(todayIso: string): number | null {
  const year = Number(todayIso.slice(0, 4));
  const month = Number(todayIso.slice(5, 7));
  const day = Number(todayIso.slice(8, 10));
  if (month === 12 && day >= 26) return year;
  if (month === 1 && day <= CARD_UNTIL) return year - 1;
  return null;
}

/** How a line's size is set from its length, so a short one is large and a long one still fits. */
export function lineSize(text: string): "lg" | "md" | "sm" {
  const n = text.trim().length;
  if (n <= 90) return "lg";
  if (n <= 220) return "md";
  return "sm";
}

const seenKey = (coupleId: string, year: number) => `amorae:year:seen:${coupleId}:${year}`;

/** Whether this phone has read that year to its last page. */
export function yearSeen(coupleId: string, year: number): boolean {
  try {
    return window.localStorage.getItem(seenKey(coupleId, year)) === "1";
  } catch {
    return false;
  }
}

export function markYearSeen(coupleId: string, year: number) {
  try {
    window.localStorage.setItem(seenKey(coupleId, year), "1");
  } catch {
    // Private mode: the card keeps saying it is ready, which is no harm.
  }
}

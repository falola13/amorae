/**
 * The church year around Christmas, worked out from a calendar date alone:
 * Advent from its first Sunday to Christmas Eve, then Christmastide from
 * Christmas Day to Epiphany (6 January). Every other day has no season.
 *
 * Dates are "YYYY-MM-DD" in the couple's own day, the same `todayIso` every
 * screen uses. Day counts go through UTC so a clock change can't lose one.
 */

export type Season =
  | {
      kind: "advent";
      /** 1 on Advent Sunday. */
      day: number;
      /** 1–4; the candle count. */
      week: 1 | 2 | 3 | 4;
      /** How many days Advent has this year: 22 to 28. */
      length: number;
      daysToChristmas: number;
    }
  | {
      kind: "christmastide";
      /** 1 on Christmas Day, 13 on Epiphany. */
      day: number;
    };

export type SeasonKind = Season["kind"];

const DAY = 86_400_000;

const dayNumber = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY;

/** Advent Sunday of `year`: the fourth Sunday before Christmas Day. */
export function adventSunday(year: number): { month: number; day: number } {
  const christmas = new Date(Date.UTC(year, 11, 25));
  const weekday = christmas.getUTCDay();
  // The last Sunday before the 25th (a week back if the 25th is a Sunday), then three more.
  const back = (weekday === 0 ? 7 : weekday) + 21;
  const first = new Date(christmas.getTime() - back * DAY);
  return { month: first.getUTCMonth() + 1, day: first.getUTCDate() };
}

export function seasonOn(isoDate: string): Season | null {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  const n = dayNumber(y, m, d);

  // The first days of January belong to the Christmas before.
  if (m === 1) {
    if (d > 6) return null;
    return { kind: "christmastide", day: n - dayNumber(y - 1, 12, 25) + 1 };
  }
  if (m === 12 && d >= 25) return { kind: "christmastide", day: d - 24 };

  const a = adventSunday(y);
  const start = dayNumber(y, a.month, a.day);
  const eve = dayNumber(y, 12, 24);
  if (n < start || n > eve) return null;
  const day = n - start + 1;
  return {
    kind: "advent",
    day,
    week: Math.min(4, Math.ceil(day / 7)) as 1 | 2 | 3 | 4,
    length: eve - start + 1,
    daysToChristmas: dayNumber(y, 12, 25) - n,
  };
}

const ADVENT_WEEKS = ["Hope", "Peace", "Joy", "Love"] as const;

/** The candle's word for each week of Advent. */
export const adventTheme = (week: 1 | 2 | 3 | 4) => ADVENT_WEEKS[week - 1];

const NTH_WEEK = ["first", "second", "third", "fourth"] as const;

/** The name of the day, for the line under Home's masthead. */
export function seasonName(s: Season): string {
  if (s.kind === "advent") return `The ${NTH_WEEK[s.week - 1]} week of Advent`;
  switch (s.day) {
    case 1:
      return "Christmas Day";
    case 7:
      return "New Year’s Eve";
    case 8:
      return "New Year’s Day";
    case 13:
      return "Epiphany";
    default:
      return "Christmastide";
  }
}

/** The line under the day's reading: how far off Christmas is, or where in the twelve days. */
export function seasonCount(s: Season): string {
  if (s.kind === "advent") {
    if (s.daysToChristmas === 1) return "Christmas is tomorrow";
    return `${s.daysToChristmas} days to Christmas`;
  }
  if (s.day <= 12) {
    const nth = [
      "first",
      "second",
      "third",
      "fourth",
      "fifth",
      "sixth",
      "seventh",
      "eighth",
      "ninth",
      "tenth",
      "eleventh",
      "twelfth",
    ];
    return `The ${nth[s.day - 1]} day of Christmas`;
  }
  return "The last day of Christmas";
}

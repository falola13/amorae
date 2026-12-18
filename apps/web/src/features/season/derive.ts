/**
 * The church year around Christmas, worked out from a calendar date alone:
 * Advent from its first Sunday to Christmas Eve, then Christmastide from
 * Christmas Day to Epiphany (6 January). Three more are kept: Valentine’s
 * week (8–14 February), Holy Week, and Easter's week with its octave.
 * Every other day has no season.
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
    }
  | {
      kind: "valentine";
      /** 6 on 8 February, 0 on the fourteenth. */
      daysToFourteenth: number;
    }
  | {
      kind: "holyweek";
      /** 1 on Palm Sunday, 7 on Holy Saturday. */
      day: number;
      daysToEaster: number;
    }
  | {
      kind: "easter";
      /** 1 on Easter Day, 8 on the Sunday after. */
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

/** Easter Day of `year` (Gregorian), by the Anonymous Gregorian algorithm. */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const sum = h + l - 7 * m + 114;
  return { month: Math.floor(sum / 31), day: (sum % 31) + 1 };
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
  if (n >= start && n <= eve) {
    const day = n - start + 1;
    return {
      kind: "advent",
      day,
      week: Math.min(4, Math.ceil(day / 7)) as 1 | 2 | 3 | 4,
      length: eve - start + 1,
      daysToChristmas: dayNumber(y, 12, 25) - n,
    };
  }

  if (m === 2 && d >= 8 && d <= 14) return { kind: "valentine", daysToFourteenth: 14 - d };

  const e = easterSunday(y);
  const easter = dayNumber(y, e.month, e.day);
  if (n >= easter - 7 && n < easter) {
    return { kind: "holyweek", day: n - (easter - 7) + 1, daysToEaster: easter - n };
  }
  if (n >= easter && n <= easter + 7) return { kind: "easter", day: n - easter + 1 };
  return null;
}

const ADVENT_WEEKS = ["Hope", "Peace", "Joy", "Love"] as const;

/** The candle's word for each week of Advent. */
export const adventTheme = (week: 1 | 2 | 3 | 4) => ADVENT_WEEKS[week - 1];

const ORDINAL_WORDS = [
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

const NTH_WEEK = ["first", "second", "third", "fourth"] as const;

/** The name of the day, for the line under Home's masthead. */
export function seasonName(s: Season): string {
  if (s.kind === "advent") return `The ${NTH_WEEK[s.week - 1]} week of Advent`;
  if (s.kind === "valentine") {
    return s.daysToFourteenth === 0 ? "Valentine’s Day" : "Valentine’s week";
  }
  if (s.kind === "holyweek") {
    switch (s.day) {
      case 1:
        return "Palm Sunday";
      case 5:
        return "Maundy Thursday";
      case 6:
        return "Good Friday";
      case 7:
        return "Holy Saturday";
      default:
        return "Holy Week";
    }
  }
  if (s.kind === "easter") {
    if (s.day === 1) return "Easter Day";
    if (s.day === 8) return "The Sunday after Easter";
    return "Easter week";
  }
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
  if (s.kind === "valentine") {
    if (s.daysToFourteenth === 0) return "Today";
    if (s.daysToFourteenth === 1) return "Tomorrow is the fourteenth";
    return `${s.daysToFourteenth} days to the fourteenth`;
  }
  if (s.kind === "holyweek") {
    if (s.daysToEaster === 1) return "Easter is tomorrow";
    return `${s.daysToEaster} days to Easter`;
  }
  if (s.kind === "easter") {
    if (s.day === 1) return "He is risen";
    return `The ${ORDINAL_WORDS[s.day - 1]} day of Easter`;
  }
  if (s.day <= 12) {
    return `The ${ORDINAL_WORDS[s.day - 1]} day of Christmas`;
  }
  return "The last day of Christmas";
}

import type { Planned, StudioDocument } from "./schemas";

// The creator's calendar turned into instants, as the API's schedule.go does
// it. This copy only feeds the preview and the editor's own hints: the server
// works the times out again and is the one that decides what opens.

const DAY = 86_400_000;

const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string) {
  let f = formats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formats.set(zone, f);
  }
  return f;
}

export function validZone(zone: string): boolean {
  try {
    format(zone);
    return true;
  } catch {
    return false;
  }
}

/** What a clock and a calendar in `zone` read at an instant. */
export function wallAt(at: number, zone: string): { date: string; time: string; offset: number } {
  const p = Object.fromEntries(
    format(zone)
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const date = `${p.year}-${p.month}-${p.day}`;
  const wall = Date.parse(`${date}T${p.hour}:${p.minute}:${p.second}Z`);
  return {
    date,
    time: `${p.hour}:${p.minute}`,
    offset: Math.round((wall - Math.floor(at / 1000) * 1000) / 60_000),
  };
}

export type Wall =
  | { ok: true; at: number; offset: number }
  /** The clocks skip it, or show it twice (`choices`: the two offsets). */
  | { ok: false; why: "missing" }
  | { ok: false; why: "twice"; choices: number[] };

export function resolveWall(date: string, time: string, zone: string, offset?: number): Wall {
  const naive = Date.parse(`${date}T${time}:00Z`);
  const found = new Map<number, number>();
  // A zone never moves by more than a day, so a day either side sees both
  // sides of any change.
  for (let h = -26; h <= 26; h++) {
    const o = wallAt(naive + h * 3_600_000, zone).offset;
    const at = naive - o * 60_000;
    if (wallAt(at, zone).offset === o) found.set(at, o);
  }
  const all = [...found].sort(([a], [b]) => a - b);
  if (all.length === 0) return { ok: false, why: "missing" };
  if (all.length === 1) return { ok: true, at: all[0][0], offset: all[0][1] };
  const chosen = all.find(([, o]) => o === offset);
  if (chosen) return { ok: true, at: chosen[0], offset: chosen[1] };
  return { ok: false, why: "twice", choices: all.map(([, o]) => o) };
}

/** Calendar days, never a count of hours. */
export const addCalendarDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

export const calendarDaysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

export type Plan = {
  startsAt: number | null;
  finalAt: number | null;
  /** When they can first know there is anything. */
  discoveryAt: number | null;
  /** In the order they open. A chapter whose time doesn't exist isn't here. */
  releases: Planned[];
};

/** The first moment of a day. Where the clocks skip midnight, the first one there is. */
function dayStart(date: string, zone: string): number {
  const at = resolveWall(date, "00:00", zone);
  if (at.ok) return at.at;
  const naive = Date.parse(`${date}T00:00:00Z`);
  const before = wallAt(naive - DAY, zone).offset;
  return naive - before * 60_000;
}

export function planOf(d: StudioDocument): Plan {
  const startsAt = dayStart(addCalendarDays(d.event_date, -d.countdown_days), d.timezone);
  const final = resolveWall(
    d.event_date,
    d.final_local_time,
    d.timezone,
    d.final_utc_offset_minutes,
  );
  const releases = d.releases
    .flatMap((r): Planned[] => {
      const at = resolveWall(r.local_date, r.local_time, d.timezone, r.utc_offset_minutes);
      if (!at.ok) return [];
      return [
        {
          release_id: r.id,
          opens_at: new Date(at.at).toISOString(),
          local_date: r.local_date,
          local_time: r.local_time,
          utc_offset_minutes: at.offset,
          blocks: r.block_ids.length,
        },
      ];
    })
    .sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at));
  const first = releases.length > 0 ? Date.parse(releases[0].opens_at) : null;
  return {
    startsAt,
    finalAt: final.ok ? final.at : null,
    discoveryAt:
      first === null ? null : d.discovery.mode === "countdown" ? Math.min(startsAt, first) : first,
    releases,
  };
}

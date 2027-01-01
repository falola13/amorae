import { apiPath, http } from "@/lib/api/http";
import type {
  AnsweredPrayer,
  PrayerIdea,
  PrayerPoint,
  PrayerWeek,
  TodayRequests,
} from "@/lib/api/types";

/**
 * The parts of a prayer that saving the week may change. Whether it was answered
 * has its own writes, and the API turns away a point that carries it.
 */
export const asWritten = ({
  id,
  title,
  text,
  scripture,
  verse,
  position,
  weekdays,
}: PrayerPoint): PrayerPoint => ({ id, title, text, scripture, verse, position, weekdays });

export const prayersApi = {
  current: () => http.get<PrayerWeek>("/prayers/current").then((r) => r.data),
  history: () => http.get<PrayerWeek[]>("/prayers/history").then((r) => r.data),
  week: (id: string) => http.get<PrayerWeek>(apiPath`/prayers/weeks/${id}`).then((r) => r.data),
  savePoints: (points: PrayerPoint[]) =>
    http
      .put<PrayerWeek>("/prayers/current/points", { points: points.map(asWritten) })
      .then((r) => r.data),
  publish: () => http.post<PrayerWeek>("/prayers/current/publish").then((r) => r.data),
  complete: (pointId: string) =>
    http.post<PrayerWeek>(apiPath`/prayers/points/${pointId}/complete`).then((r) => r.data),
  uncomplete: (pointId: string) =>
    http.delete<PrayerWeek>(apiPath`/prayers/points/${pointId}/complete`).then((r) => r.data),
  answered: () => http.get<AnsweredPrayer[]>("/prayers/answered").then((r) => r.data),
  // PUT, not POST: saying this twice means the same as saying it once, and
  // the second time is an edit of the note rather than a second answer.
  setAnswered: (pointId: string, note: string) =>
    http
      .put<PrayerWeek>(apiPath`/prayers/points/${pointId}/answered`, { note })
      .then((r) => r.data),
  unsetAnswered: (pointId: string) =>
    http.delete<PrayerWeek>(apiPath`/prayers/points/${pointId}/answered`).then((r) => r.data),
  reflection: (weekId: string, reflection: string) =>
    http
      .patch<PrayerWeek>(apiPath`/prayers/weeks/${weekId}/reflection`, { reflection })
      .then((r) => r.data),
  /** Ask for drafted prayers. `request` is the person's own words, "" for none. */
  suggest: (request: string) =>
    http
      .post<{ points: PrayerIdea[] }>("/prayers/suggestions", request ? { request } : {})
      .then((r) => r.data.points),
  todayRequests: () => http.get<TodayRequests>("/prayers/requests/today").then((r) => r.data),
  // PUT: asking again today is an edit, not a second request.
  ask: (text: string) =>
    http.put<TodayRequests>("/prayers/requests/today", { text }).then((r) => r.data),
  withdraw: () => http.delete<TodayRequests>("/prayers/requests/today").then((r) => r.data),
  prayedFor: (done: boolean) =>
    (done
      ? http.post<TodayRequests>("/prayers/requests/today/prayed")
      : http.delete<TodayRequests>("/prayers/requests/today/prayed")
    ).then((r) => r.data),
};

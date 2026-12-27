import type { QueryClient } from "@tanstack/react-query";

import type { PrayerIdea, PrayerPoint, PrayerWeek, TodayRequests } from "@/lib/api/types";
import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { prayersApi } from "./api";

export type CompletionVars = { pointId: string; done: boolean };

/** A prayer is on screen from this week or a past one, so both caches change. */
function patchPoint(qc: QueryClient, pointId: string, change: Partial<PrayerPoint>) {
  const apply = (w?: PrayerWeek) =>
    w && { ...w, points: w.points.map((p) => (p.id === pointId ? { ...p, ...change } : p)) };
  qc.setQueryData<PrayerWeek>(keys.week, apply);
  qc.setQueriesData<PrayerWeek>({ queryKey: keys.weeksById }, apply);
}

// Every write the prayers feature makes, declared once (see lib/query/mutations.ts).
export const prayerWrites = {
  // Toggles share a scope so they're sent one at a time, in order:
  // "prayed, then undo" can never land reversed.
  completion: defineWrite({
    mutationKey: ["prayers", "completion"],
    mutationFn: ({ pointId, done }: CompletionVars) =>
      done ? prayersApi.complete(pointId) : prayersApi.uncomplete(pointId),
    invalidates: [keys.week],
    scope: "prayers.completion",
    idempotent: "one row per (point, person), so marking or unmarking twice settles the same way.",
  }),
  savePoints: defineWrite({
    mutationKey: ["prayers", "savePoints"],
    mutationFn: (points: PrayerPoint[]) => prayersApi.savePoints(points),
    invalidates: [keys.week],
    // Shared with publish, so a week saved offline is sent before it is shared.
    scope: "prayers.week",
    idempotent: "sends the whole week, so a replay rewrites the same list rather than appending.",
  }),
  // Waits for an answer on screen (a model call, limited per day), so it never queues,
  // and the sheet shows the server's message itself.
  suggest: defineWrite<string, PrayerIdea[]>({
    mutationKey: ["prayers", "suggest"],
    mutationFn: (request: string) => prayersApi.suggest(request),
    invalidates: [],
    handlesError: true,
    onlineOnly: true,
  }),
  publish: defineWrite<void, PrayerWeek>({
    mutationKey: ["prayers", "publish"],
    mutationFn: () => prayersApi.publish(),
    invalidates: [keys.week, keys.history],
    scope: "prayers.week",
    idempotent: "publishing a week that is already published changes nothing.",
  }),
  // Note is sent with the mark, not after — two round trips would leave a moment where it's answered
  // but the reason is missing.
  answer: defineWrite({
    mutationKey: ["prayers", "answer"],
    mutationFn: ({ pointId, note }: { pointId: string; note: string }) =>
      prayersApi.setAnswered(pointId, note),
    invalidates: [keys.week, keys.history, keys.weeksById, keys.answered],
    scope: "prayers.answer",
    idempotent: "sets one point to answered with a given note, so a replay lands the same state.",
    optimistic: (qc, { pointId, note }) => {
      patchPoint(qc, pointId, { answered_at: new Date().toISOString(), answer_note: note });
    },
  }),
  unanswer: defineWrite({
    mutationKey: ["prayers", "unanswer"],
    mutationFn: ({ pointId }: { pointId: string }) => prayersApi.unsetAnswered(pointId),
    invalidates: [keys.week, keys.history, keys.weeksById, keys.answered],
    scope: "prayers.answer",
    idempotent: "clears the mark, which is already clear the second time.",
    optimistic: (qc, { pointId }) => {
      patchPoint(qc, pointId, {
        answered_at: undefined,
        answered_on: undefined,
        answer_note: undefined,
      });
    },
  }),
  reflection: defineWrite({
    mutationKey: ["prayers", "reflection"],
    mutationFn: ({ weekId, text }: { weekId: string; text: string }) =>
      prayersApi.reflection(weekId, text),
    invalidates: [keys.history, keys.week, keys.weeksById],
    idempotent: "one reflection per person per week, replaced rather than added to.",
    optimistic: (qc, { weekId, text }) => {
      const apply = (w?: PrayerWeek) =>
        w && w.id === weekId ? { ...w, reflection: text || undefined } : w;
      qc.setQueryData<PrayerWeek>(keys.week, apply);
      qc.setQueryData<PrayerWeek>(keys.weekById(weekId), apply);
    },
  }),
  ask: defineWrite({
    mutationKey: ["prayers", "ask"],
    mutationFn: (text: string) => prayersApi.ask(text),
    invalidates: [keys.requestsToday],
    idempotent: "one request per person per day, so a replay rewrites the same line.",
  }),
  withdraw: defineWrite<void, TodayRequests>({
    mutationKey: ["prayers", "withdraw"],
    mutationFn: () => prayersApi.withdraw(),
    invalidates: [keys.requestsToday],
    idempotent: "deleting what is already gone changes nothing.",
  }),
  prayedFor: defineWrite({
    mutationKey: ["prayers", "prayedFor"],
    mutationFn: (done: boolean) => prayersApi.prayedFor(done),
    invalidates: [keys.requestsToday],
    // Same scope idea as completion: "prayed, then undo" can never land reversed.
    scope: "prayers.prayedFor",
    idempotent: "sets one flag on one row, so a replay lands the same state.",
  }),
};

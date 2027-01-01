"use client";

import { MutationCache, QueryClient } from "@tanstack/react-query";

import { isApiError } from "@/lib/api/errors";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api/envelope";
import { notify } from "@/lib/store/toast";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      /** The caller shows this mutation's errors itself (e.g. inline form errors), so skip the toast. */
      handlesError?: boolean;
    };
  }
}

/** Prefer the API's per-field messages over the generic wrapper message
 *  ("Some fields are invalid."); joined, since a form wrong twice should say so once. */
export function readableMessage(error: unknown): string {
  if (!isApiError(error)) return GENERIC_ERROR_MESSAGE;
  const fields = Object.values(error.fields ?? {}).filter(Boolean);
  return fields.length > 0 ? fields.join(" ") : error.message;
}

/** Worth asking again: the server failed, or never answered (status 0: a timeout
 *  or a dropped connection). A 4xx is an answer, and won't change. */
const mayPass = (error: unknown) => !isApiError(error) || error.status === 0 || error.status >= 500;

/** Every query: two more tries. */
export const retryHiccup = (count: number, error: unknown) => mayPass(error) && count < 2;

/**
 * For the request the whole app waits on. Free hosting puts the server to sleep
 * when nobody is about, and it takes about a minute to wake, longer than one
 * request may wait: so keep asking for around a minute and a half before
 * calling it a failure.
 */
export const untilAwake = {
  retry: (count: number, error: unknown) => mayPass(error) && count < 7,
  retryDelay: (attempt: number) => Math.min(1000 * 2 ** attempt, 8000),
};

/**
 * Two policies, once, instead of per page:
 * - Failed mutations toast the API's message, unless `meta.handlesError` or a 401 (app shell handles that).
 * - Queries serve cached data offline. Mutations default to "online" mode, so
 *   an offline write is *paused* (optimistic update shows now, sent on reconnect)
 *   and survives a restart (persist.ts) — unless marked `onlineOnly` (mutations.ts), which fails instead.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (mutation.meta?.handlesError) return;
        if (isApiError(error) && error.status === 401) return;
        notify(readableMessage(error));
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        networkMode: "offlineFirst",
        retry: retryHiccup,
      },
    },
  });
}

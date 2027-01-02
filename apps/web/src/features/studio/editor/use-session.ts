"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { useOnline } from "@/lib/query/offline";
import { studioApi } from "../api";
import { useKeepDraft } from "../hooks";
import type { Draft } from "../schemas";
import { DraftSession } from "./session";

/**
 * One draft being changed on this screen: saved as they go, when the app is
 * put away, when the connection returns, and on the way out.
 */
export function useSession(draft: Draft) {
  const online = useOnline();
  const cache = useKeepDraft();
  const [session] = useState(
    () =>
      new DraftSession(draft, {
        save: async (...args) => {
          const saved = await studioApi.save(...args);
          cache.keep(saved);
          return saved;
        },
        load: studioApi.get,
        online: () => navigator.onLine,
      }),
  );
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);

  useEffect(() => {
    if (online) session.retry();
  }, [online, session]);

  useEffect(() => {
    const hidden = () => document.hidden && void session.flush();
    const closing = (e: BeforeUnloadEvent) => {
      if (session.dirty) e.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", closing);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", closing);
      // Gone by the phone's Back with a moment's typing still to send.
      void session.flush().then(cache.left);
    };
  }, [session, cache]);

  const opened = useMemo(
    () => new Set(snap.draft.opened.releases.map((r) => r.id)),
    [snap.draft.opened],
  );
  const stuck = snap.save === "offline" || snap.save === "failed" || snap.save === "conflict";
  return { session, snap, opened, stuck };
}

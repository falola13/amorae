"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { useMe } from "@/features/couple/hooks";
import { keys } from "@/lib/query/keys";
import { useWrite } from "@/lib/query/mutations";
import { studioApi as api } from "./api";
import type { Draft } from "./schemas";
import { studioWrites as w } from "./writes";

// What one person made and what was made for them sit under different keys,
// and both under whose they are, so neither can be read as the other.

/** While a received page is on screen it asks again this often. */
const WATCH_MS = 60_000;

const useViewer = () => useMe().data?.id ?? "";

export const useStudioStatus = () =>
  useQuery({ queryKey: keys.studioStatus, queryFn: api.status, staleTime: 5 * 60_000 });

export function useExperiences(enabled = true) {
  const me = useViewer();
  return useInfiniteQuery({
    queryKey: [...keys.studioOwn, me, "list"],
    queryFn: ({ pageParam }) => api.list(pageParam || undefined),
    initialPageParam: "",
    getNextPageParam: (last) => last.next_cursor,
    enabled: enabled && me !== "",
  });
}

/**
 * One design, fresh each time it is opened. The editor holds the working copy
 * from there, so this must not refetch underneath it.
 */
export function useExperience(id: string, fresh = false) {
  const me = useViewer();
  return useQuery({
    queryKey: [...keys.studioOwn, me, "one", id],
    queryFn: () => api.get(id),
    enabled: me !== "",
    refetchOnMount: fresh ? "always" : true,
  });
}

/**
 * The editor saves outside React Query, so it puts what came back where the
 * preview will look, and has the list read again once it is done.
 */
export function useKeepDraft() {
  const me = useViewer();
  const qc = useQueryClient();
  return useMemo(
    () => ({
      keep: (d: Draft) => void qc.setQueryData([...keys.studioOwn, me, "one", d.id], d),
      left: () => void qc.invalidateQueries({ queryKey: [...keys.studioOwn, me, "list"] }),
    }),
    [qc, me],
  );
}

export function useAssets(id: string) {
  const me = useViewer();
  return useQuery({
    queryKey: [...keys.studioAssets, me, id],
    queryFn: () => api.assets(id),
    enabled: me !== "",
  });
}

export function useVersions(id: string) {
  const me = useViewer();
  return useQuery({
    queryKey: [...keys.studioVersions, me, id],
    queryFn: () => api.versions(id),
    enabled: me !== "",
  });
}

export function useEventEntries(eventId: string, enabled = true) {
  const me = useViewer();
  return useQuery({
    queryKey: [...keys.studioEntries, me, eventId],
    queryFn: () => api.entries(eventId),
    enabled: enabled && me !== "",
  });
}

export function useDesigns() {
  const me = useViewer();
  return useQuery({ queryKey: [...keys.studioDesigns, me], queryFn: api.designs, enabled: !!me });
}

export function useReceived() {
  const me = useViewer();
  return useInfiniteQuery({
    queryKey: [...keys.studioReceived, me, "list"],
    queryFn: ({ pageParam }) => api.received(pageParam || undefined),
    initialPageParam: "",
    getNextPageParam: (last) => last.next_cursor,
    enabled: me !== "",
  });
}

export function useReceivedOne(id: string) {
  const me = useViewer();
  return useQuery({
    queryKey: [...keys.studioReceived, me, "one", id],
    queryFn: () => api.receivedOne(id),
    enabled: me !== "",
    refetchInterval: WATCH_MS,
    // Coming back to the app is when the next chapter is most likely due.
    refetchOnWindowFocus: "always",
  });
}

export const useCreateExperience = () => useWrite(w.create);
export const useRemoveExperience = () => useWrite(w.remove);
export const useCheckpoint = () => useWrite(w.checkpoint);
export const useRestore = () => useWrite(w.restore);
export const usePublish = () => useWrite(w.publish);
export const useCancelExperience = () => useWrite(w.cancel);
export const useDuplicate = () => useWrite(w.duplicate);
export const useLinkEvent = () => useWrite(w.link);
export const useUnlinkEvent = () => useWrite(w.unlink);
export const useRemoveAsset = () => useWrite(w.removeAsset);
export const useAddDesign = () => useWrite(w.addDesign);
export const useSaveDesign = () => useWrite(w.saveDesign);
export const useRemoveDesign = () => useWrite(w.removeDesign);
export const useOpenChapter = () => useWrite(w.open);
export const useReact = () => useWrite(w.react);

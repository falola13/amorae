"use client";

import { useQuery } from "@tanstack/react-query";

import { keys } from "@/lib/query/keys";
import { useWrite } from "@/lib/query/mutations";
import { themesApi as api } from "./api";
import { themeWrites as w } from "./writes";

export const useThemes = () => useQuery({ queryKey: keys.themes, queryFn: api.list });
export const useTheme = (year: number | null) =>
  useQuery({
    queryKey: keys.theme(year ?? 0),
    queryFn: () => api.get(year ?? 0),
    enabled: year !== null,
  });

export const useAddLine = () => useWrite(w.addLine);
export const useUpdateLine = () => useWrite(w.updateLine);
export const useDeleteLine = () => useWrite(w.deleteLine);
export const useAddEntry = () => useWrite(w.addEntry);
export const useUpdateEntry = () => useWrite(w.updateEntry);
export const useDeleteEntry = () => useWrite(w.deleteEntry);

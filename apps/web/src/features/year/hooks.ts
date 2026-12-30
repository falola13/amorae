"use client";

import { useQuery } from "@tanstack/react-query";

import { keys } from "@/lib/query/keys";
import { yearApi as api } from "./api";

/** Which years have a book to open. */
export const useYears = (enabled = true) =>
  useQuery({ queryKey: keys.years, queryFn: api.years, enabled });

/**
 * One year's book. Held for the visit: it is the same book all day, and a
 * story that reshuffled under a thumb on returning to the tab would be worse
 * than one a few minutes old.
 */
export const useYearBook = (year: number | null) =>
  useQuery({
    queryKey: keys.year(year ?? 0),
    queryFn: () => api.book(year ?? 0),
    enabled: year !== null,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });

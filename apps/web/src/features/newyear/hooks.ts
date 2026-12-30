"use client";

import { useQuery } from "@tanstack/react-query";

import { keys } from "@/lib/query/keys";
import { useWrite } from "@/lib/query/mutations";
import { newYearApi as api } from "./api";
import { newYearWrites as w } from "./writes";

export const useNewYear = (enabled = true) =>
  useQuery({ queryKey: keys.newYear, queryFn: api.get, enabled });

export const useWriteNewYearLetter = () => useWrite(w.writeLetter);

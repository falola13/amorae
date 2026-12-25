"use client";

import { useQuery } from "@tanstack/react-query";

import { keys } from "@/lib/query/keys";
import { useWrite } from "@/lib/query/mutations";
import { birthdayApi as api } from "./api";
import { birthdayWrites as w } from "./writes";

/** Both birthdays, mine and my partner's; either side is null when it isn't saved. */
export const useBirthday = () => useQuery({ queryKey: keys.birthday, queryFn: api.get });

export const useWriteBirthdayLetter = () => useWrite(w.writeLetter);
export const useBirthdayCheer = () => useWrite(w.cheer);

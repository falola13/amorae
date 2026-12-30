"use client";

import { useSyncExternalStore } from "react";

import { Row } from "@/components/ui/kit";
import { routes } from "@/lib/routes";
import { hasLetters, inLetterSeason, letterCard, letterRead, opensWhen } from "./derive";
import { useNewYear } from "./hooks";

const never = () => () => {};

/** Whether this phone has opened that letter. False on the server and until it can be looked up. */
export function useLetterRead(letterId: string | undefined) {
  return useSyncExternalStore(
    never,
    () => letterRead(letterId),
    () => false,
  );
}

/**
 * Home, from 26 December to 14 January: the letter to write, the one that is
 * waiting, or the one that has opened. The rest of the year it asks nothing
 * of the server and shows nothing.
 */
export function NewYearHomeCard({ todayIso, partner }: { todayIso: string; partner: string }) {
  const season = inLetterSeason(todayIso);
  const n = useNewYear(season).data;
  const read = useLetterRead(n?.theirs?.id);
  const card = season ? letterCard(n, partner, read) : null;
  if (!card) return null;
  return (
    <section className="pebble mt-6 px-[18px] py-1">
      <Row
        icon={card.icon}
        title={card.title}
        sub={card.sub}
        href={card.write ? routes.newYearLetter : routes.newYear}
        last
      />
    </section>
  );
}

/** Our story: the way to the letters, whenever there are some or some can be written. */
export function NewYearShelf() {
  const n = useNewYear().data;
  if (!n || !hasLetters(n)) return null;
  const s = n.season;
  return (
    <section className="pebble mt-3 px-[18px] py-1">
      <Row
        icon="letter"
        title="New Year letters"
        sub={
          s && s.days_until > 0
            ? `A letter each, sealed until ${opensWhen(s)}.`
            : "A letter each, every new year."
        }
        href={routes.newYear}
        last
      />
    </section>
  );
}

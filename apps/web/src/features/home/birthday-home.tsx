"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { Icon } from "@/components/icons";
import { Main } from "@/components/layout/screen";
import { BirthdayArt } from "@/features/birthday/art";
import { MineDay, PartnerDay } from "@/features/birthday/day";
import { SectionHeading } from "@/features/birthday/sections";
import type { BirthdayDay, Couple, Event, Goal, PrayerWeek } from "@/lib/api/types";
import { routes } from "@/lib/routes";
import { ThisWeek } from "./anniversary-home";
import { StillToday } from "./still-today";

/**
 * Home, on a birthday. Like the anniversary's, a different screen rather
 * than new colours on the usual one: the photograph, the greeting and the
 * day lead, and the ordinary week follows underneath. On my birthday it is
 * my day (the letter, my year, a blessing); on my partner's, the cheer and
 * a way into theirs. No snow and no season countdown here, even in
 * Christmastide: one occasion at a time.
 */
export function BirthdayHome({
  whose,
  day,
  couple,
  todayIso,
  nextEvent,
  goal,
  week,
  weekPrompt,
  unread,
}: {
  whose: "mine" | "partner";
  day: BirthdayDay;
  couple: Couple;
  todayIso: string;
  /** The next plan after today, if any. */
  nextEvent: Event | null;
  goal: { goal: Goal; total: number } | null;
  week: PrayerWeek | undefined;
  /** The "set this week's prayers" card, when the week isn't shared yet. */
  weekPrompt: ReactNode;
  unread: number;
}) {
  // A tab root has no back button: only the two icons, on paper chips so they
  // read over the photograph.
  const icons = (
    <div data-over-photo className="-mr-2 flex items-center justify-end gap-2 pt-1.5">
      <Link
        href={routes.inbox}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        className="press relative flex h-11 w-11 items-center justify-center rounded-full text-ink"
      >
        <Icon name="bell" size={22} />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-plum"
          />
        ) : null}
      </Link>
      <Link
        href={routes.eventNew({ on: todayIso })}
        aria-label="Add a plan for today"
        className="press flex h-11 w-11 items-center justify-center rounded-full text-ink"
      >
        <Icon name="plus" size={24} />
      </Link>
    </div>
  );
  return (
    <>
      {/* My own day brings its photograph with it (TodayHero). */}
      {whose === "mine" ? null : <BirthdayArt />}
      <Main className="pb-8">
        {whose === "mine" ? (
          <MineDay day={day} couple={couple} onHome actions={icons} />
        ) : (
          <>
            {icons}
            <PartnerDay day={day} couple={couple} compact />
          </>
        )}

        {couple.partner ? (
          <>
            {weekPrompt}
            <ThisWeek
              className="mt-12 border-t border-line pt-10"
              heading={<SectionHeading kicker="Also today">This week</SectionHeading>}
              week={week}
              nextEvent={nextEvent}
              goal={goal}
              todayIso={todayIso}
              partner={couple.partner.display_name}
            />
            <StillToday partner={couple.partner.display_name} todayIso={todayIso} />
          </>
        ) : null}
      </Main>
    </>
  );
}

"use client";

import type { ReactNode } from "react";

import { Initial, LinkButton, LiquidHeart, Section, Segments } from "@/components/ui/kit";
import { setterWord, todaysPoints } from "@/features/prayers/derive";
import { SeasonReading } from "@/features/season/components";
import type { Season } from "@/features/season/derive";
import { useTodayRequests } from "@/features/prayers/hooks";
import type { Couple, PrayerWeek } from "@/lib/api/types";
import { routes } from "@/lib/routes";
import { DidntLoad } from "./didnt-load";
import { MyRequest, TheirRequest } from "./prayer-request-card";

/**
 * Everything to do with praying today, in one place: their request if they
 * asked, the week's progress and the one primary action, whether they have
 * prayed, and your own request as a quiet line underneath. Until the week is
 * shared it holds the prompt to share it instead of progress.
 */
export function TodaysPrayer({
  couple,
  week,
  weekPrompt,
  onRetry,
  reminder,
  askToken,
  season,
}: {
  couple: Couple;
  /** Advent to Epiphany: the day's reading leads the section. */
  season?: Season | null;
  week: PrayerWeek | undefined;
  weekPrompt: ReactNode;
  /** The week couldn’t be fetched: try again. */
  onRetry?: () => void;
  reminder: string | null;
  askToken?: number;
}) {
  const requests = useTodayRequests();
  const partner = couple.partner?.display_name ?? "your partner";
  const first = partner.split(" ")[0];
  const theirs = requests.data?.theirs ?? null;
  const mine = requests.data?.mine ?? null;
  const total = week?.status === "published" ? todaysPoints(week).length : 0;
  const done = week?.my_completed.length ?? 0;

  return (
    <Section label="Today’s prayer" className="mt-8">
      {season ? <SeasonReading season={season} /> : null}
      {theirs ? (
        <div id="today-request" className="scroll-mt-24 rounded-[14px]">
          <TheirRequest request={theirs} first={first} />
        </div>
      ) : null}

      {week?.status === "published" ? (
        <>
          {/* Named, so the bar can't be read as the progress of their request above it. */}
          <div
            className={
              theirs
                ? "mt-6 flex flex-col gap-2"
                : season
                  ? "mt-5 flex flex-col gap-2"
                  : "mt-1 flex flex-col gap-2"
            }
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-body font-semibold">The week’s prayers</span>
              <span className="lining text-support text-stone">
                {total > 0 ? `${done} of ${total} today · ` : ""}set by{" "}
                {setterWord(week, couple.me.id, partner)}
              </span>
            </div>
            {total > 0 ? <Segments total={total} done={done} height={4} /> : null}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <LinkButton href={routes.prayerMode()} className="grow">
              {total === 0 || done >= total
                ? "Open prayer mode"
                : done === 0
                  ? "Begin praying"
                  : "Continue praying"}
            </LinkButton>
            <span className="shrink-0 text-plum" aria-hidden="true">
              <LiquidHeart full={total > 0 && done >= total} size={30} />
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-support text-stone">
            <Initial
              letter={partner[0]}
              photoUrl={couple.partner?.photo_url}
              name={partner}
              size={22}
            />
            {total === 0
              ? "Nothing set for today"
              : week.partner_completed.length > 0
                ? `${first} has prayed today`
                : `${first} hasn’t prayed yet today`}
            {reminder ? <> &middot; reminder {reminder}</> : null}
          </div>
        </>
      ) : week || !onRetry ? (
        weekPrompt
      ) : (
        <DidntLoad what="This week’s prayers" onRetry={onRetry} />
      )}

      {requests.data ? <MyRequest request={mine} first={first} askToken={askToken} /> : null}
    </Section>
  );
}

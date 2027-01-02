"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { isTheDay } from "@/features/anniversary/derive";
import { useAnniversary } from "@/features/anniversary/hooks";
import { Occasion } from "@/features/anniversary/occasion";
import { birthdayToday } from "@/features/birthday/derive";
import { Stage, STAGE_PRIMARY, STAGE_TEXT } from "@/features/birthday/film";
import { useBirthday } from "@/features/birthday/hooks";
import { BirthdayOccasion } from "@/features/birthday/occasion";
import { useCouple } from "@/features/couple/hooks";
import { leavePage } from "@/lib/pwa/back-guard";
import { routes } from "@/lib/routes";
import { useReceived } from "./hooks";
import { markSurpriseSeen, openingTurn, surpriseSeen } from "./opening";
import type { ReceivedSummary } from "./schemas";

/**
 * Mounted once in the app shell: whatever has the whole screen today, one at
 * a time (openingTurn). The anniversary and the birthday still colour the app
 * themselves, whoever's turn it is.
 */
export function Openings() {
  const couple = useCouple().data;
  const anniversary = useAnniversary();
  const birthdays = useBirthday().data;
  const received = useReceived();
  // One announcement a visit; the rest wait on Home.
  const [announced, setAnnounced] = useState(false);

  const waiting = (received.isLoading && received.failureCount === 0) || anniversary.isLoading;
  const turn = openingTurn({
    anniversary: isTheDay(anniversary.data),
    birthday: birthdayToday(birthdays) === "mine" ? (birthdays?.mine?.on ?? null) : null,
    received: waiting ? undefined : (received.data?.pages.flatMap((p) => p.items) ?? null),
    timezone: couple?.timezone ?? "UTC",
    seen: surpriseSeen,
  });
  return (
    <>
      <Occasion />
      <BirthdayOccasion quiet={turn.who !== "birthday"} />
      {turn.who === "studio" && !announced && (
        <SurpriseOpening
          surprise={turn.surprise}
          from={couple?.partner?.display_name.split(" ")[0]}
          onClose={() => {
            markSurpriseSeen(turn.surprise.id);
            setAnnounced(true);
          }}
        />
      )}
    </>
  );
}

/** The last chapter is open: a dark room, a title, and the one thing to do. */
function SurpriseOpening({
  surprise,
  from,
  onClose,
}: {
  surprise: ReceivedSummary;
  from: string | undefined;
  onClose: () => void;
}) {
  const router = useRouter();
  return (
    <Stage labelledBy="surprise-h" onClose={onClose}>
      <div
        className="mx-auto flex w-full max-w-[520px] grow flex-col justify-center px-8"
        style={{ paddingTop: "calc(var(--safe-top) + 24px)" }}
      >
        <p className="m-0 animate-occasion-1 text-[17px] text-[#d9cfc0]">
          {from ? `From ${from}` : "For you"}
        </p>
        <h1
          id="surprise-h"
          className="m-0 mt-3 animate-occasion-2 font-text text-[48px] font-normal leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere]"
        >
          {surprise.teaser_title || "Something for you"}
        </h1>
        <p className="m-0 mt-5 animate-occasion-3 text-[17px] leading-[1.5] text-[#d9cfc0]">
          It&rsquo;s ready. Open it when you have a quiet minute.
        </p>
      </div>
      <div className="mx-auto flex w-full max-w-[520px] animate-occasion-4 flex-col gap-1 px-6 pb-safe">
        <button
          type="button"
          className={STAGE_PRIMARY}
          onClick={() => {
            // Left properly: closing first would step back over a slow journey.
            leavePage(() => router.push(routes.studioOpen(surprise.id)));
            onClose();
          }}
        >
          Open it
        </button>
        <button type="button" className={STAGE_TEXT} onClick={onClose}>
          Not now
        </button>
      </div>
    </Stage>
  );
}

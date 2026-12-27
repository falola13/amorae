"use client";

import { cx, Row } from "@/components/ui/kit";
import type { BirthdayDay, SurprisePlan } from "@/lib/api/types";
import { routes } from "@/lib/routes";
import { letterCard, planCard } from "./derive";

/**
 * The days before the partner's birthday, for the one getting ready: the
 * letter and the week's surprises, on one card. Only ever given the partner's
 * day, never mine, so the birthday person cannot be shown a hint of it.
 */
export function BirthdayAhead({
  partner,
  plan,
  todayIso,
  titled = false,
  className,
}: {
  partner: BirthdayDay;
  plan: SurprisePlan | null | undefined;
  todayIso: string;
  /** Says whose birthday and when. Not on the birthday page, whose heading already does. */
  titled?: boolean;
  className?: string;
}) {
  const letter = letterCard(partner);
  const week = plan?.birthday === partner.on ? planCard(plan, todayIso) : null;
  if (!letter && !week) return null;
  return (
    <section className={cx("pebble px-[18px] py-1", className)}>
      {titled && letter ? (
        <h2 className="m-0 border-b border-line pb-3 pt-4 font-text text-[20px] font-[500] tracking-[-0.01em]">
          {letter.title}
        </h2>
      ) : null}
      {letter ? (
        <Row
          icon={partner.letter ? "letter" : "pencil"}
          title={letter.row}
          sub={letter.sub}
          href={routes.birthdayLetter}
          last={!week}
        />
      ) : null}
      {week ? (
        <Row icon="gift" title={week.title} sub={week.sub} href={routes.birthdayPlan} last />
      ) : null}
    </section>
  );
}

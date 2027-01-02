"use client";

import { Main } from "@/components/layout/screen";
import { LinkButton, LoadProblem, Para, Skeleton, TopBar } from "@/components/ui/kit";
import { BirthdayArt } from "@/features/birthday/art";
import { localParts, writableFromLabel } from "@/features/birthday/derive";
import { useBirthday, useBirthdaySurprises } from "@/features/birthday/hooks";
import { PlanHeader, PlanWeek } from "@/features/birthday/plan";
import { useCouple } from "@/features/couple/hooks";
import { BirthdayStudioLink } from "@/features/studio/entry-points";
import { routes } from "@/lib/routes";

/**
 * The writer's plan for the partner's birthday week: a note for each
 * morning, moments at set times on the day, and reasons that open at
 * midnight. Only the writer is ever sent this; the birthday person learns of
 * each thing only as it opens.
 */
export default function BirthdayPlanPage() {
  const surprises = useBirthdaySurprises();
  const birthdays = useBirthday();
  const couple = useCouple();
  const plan = surprises.data?.for_partner ?? null;
  const partner = birthdays.data?.partner ?? null;
  const first =
    plan?.first_name ??
    partner?.first_name ??
    couple.data?.partner?.display_name.split(" ")[0] ??
    "them";
  const timezone = couple.data?.timezone ?? "UTC";
  const todayIso = localParts(new Date().toISOString(), timezone).date;

  return (
    <>
      <BirthdayArt />
      <TopBar backHref={routes.birthday()} back="Birthday" />
      <Main className="pb-16">
        {surprises.isPending || !couple.data ? (
          <div className="pt-[min(62vw,300px)] md:pt-12">
            <Skeleton lines={4} />
          </div>
        ) : surprises.isError ? (
          <div className="pt-[min(62vw,300px)] md:pt-12">
            <LoadProblem
              icon="alert"
              tone="error"
              title="The birthday week didn’t load"
              text="Nothing you wrote is lost."
              onRetry={() => void surprises.refetch()}
            />
          </div>
        ) : plan ? (
          <>
            <PlanHeader plan={plan} />
            <PlanWeek plan={plan} timezone={timezone} todayIso={todayIso} />
            <BirthdayStudioLink />
          </>
        ) : (
          <section className="pt-[min(62vw,300px)] md:max-w-[440px] md:pt-12">
            <h1 className="m-0 font-text text-display">A birthday week</h1>
            <Para size="lg" className="mt-3">
              {!couple.data.partner
                ? "Once your partner is here, you can plan their birthday week."
                : !partner
                  ? `Once ${first} adds their birthday, you can plan their week here: a note for each morning, moments on the day, and reasons you love them.`
                  : `You can plan ${first}’s birthday week from ${writableFromLabel(partner)}: a note for each morning, moments on the day, and reasons you love them.`}
            </Para>
            <LinkButton href={routes.birthday()} variant="secondary" className="mt-6">
              Back to birthdays
            </LinkButton>
          </section>
        )}
      </Main>
    </>
  );
}

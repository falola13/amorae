"use client";

import { Section } from "@/components/ui/kit";
import { nudgesToday } from "@/features/notifications/derive";
import { useInbox } from "@/features/notifications/hooks";
import { useTodayRequests } from "@/features/prayers/hooks";
import { Nudge } from "./nudge";
import { MyRequest, TheirRequest } from "./prayer-request-card";
import { QuestionCard } from "./question-card";

/**
 * What happens every day, on a day that has taken Home over: today's question,
 * the prayer each asked for, a thought sent. Their notifications all open Home,
 * so they have to be somewhere on it even then.
 */
export function StillToday({ partner, todayIso }: { partner: string; todayIso: string }) {
  const inbox = useInbox();
  const requests = useTodayRequests();
  const first = partner.split(" ")[0];
  const theirs = requests.data?.theirs ?? null;
  return (
    <>
      {requests.data ? (
        <Section label="Praying for each other" className="mt-8">
          {theirs ? <TheirRequest request={theirs} first={first} /> : null}
          <MyRequest request={requests.data.mine ?? null} first={first} />
        </Section>
      ) : null}
      <Nudge partner={partner} received={nudgesToday(inbox.data?.items ?? [], todayIso)} />
      <QuestionCard partner={partner} />
    </>
  );
}

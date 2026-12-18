"use client";

import { useActiveChallenges } from "@/features/together/hooks";
import { proposedToMe } from "@/features/together/challenges";
import { routes } from "@/lib/routes";
import { NoticeRow, useQuestionNotice, type Notice } from "./question-card";

/**
 * The single line at the top of Home that says something needs you. Only ever one, and the
 * most important: a challenge your partner proposed (it waits on a yes) before today's
 * question. Nothing when neither is waiting.
 */
export function HomeNotice({ partner, meId }: { partner: string; meId: string }) {
  const active = useActiveChallenges();
  const question = useQuestionNotice(partner);
  const first = partner.split(" ")[0];
  const proposed = proposedToMe(active.data, meId);

  const notice: Notice | null = proposed
    ? {
        href: routes.challenge(proposed.id),
        head: `${first} wants to try “${proposed.title}”`,
        line: "Tap to say yes or not now.",
      }
    : question;
  return notice ? <NoticeRow {...notice} /> : null;
}

"use client";

import { useRouter } from "next/navigation";

import { Main } from "@/components/layout/screen";
import { Button, Micro, Para, Title } from "@/components/ui/kit";
import type { Challenge } from "@/lib/api/types";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { needsMyAnswer } from "../challenges";
import { ideaMeta, planPreview } from "../ideas";
import { useLeaveChallenge, useRespondToChallenge } from "../hooks";

/**
 * A challenge that has been proposed and not yet answered, or turned down. The one who
 * proposed it waits (and may take it back); the other is asked, with a yes and a not-now.
 * Both see what is being asked: the length, the number if there is one, and a look at the days.
 */
export function ChallengeProposed({
  c,
  partner,
  meId,
}: {
  c: Challenge;
  partner: string;
  meId?: string;
}) {
  const router = useRouter();
  const respond = useRespondToChallenge();
  const withdraw = useLeaveChallenge();
  const first = partner.split(" ")[0];
  const asked = needsMyAnswer(c, meId);
  const declined = c.status === "declined";
  const meta = ideaMeta({
    days: c.days.length,
    measure: c.measure ?? "check",
    unit: c.unit ?? "",
    daily_target: c.daily_target ?? null,
    kind: c.kind,
  });
  const preview = planPreview(c.days.map((d) => d.text));

  const answer = (accept: boolean) =>
    respond.mutate(
      { id: c.id, accept },
      {
        onSuccess: () => {
          if (accept) notify("It’s on. Day 1 is yours.");
          else {
            notify("Maybe another time.");
            router.replace(routes.challenges);
          }
        },
      },
    );
  const takeBack = () =>
    withdraw.mutate(c.id, {
      onSuccess: () => {
        notify("Taken back");
        router.replace(routes.challenges);
      },
    });

  return (
    <Main>
      <div className="pt-2">
        <Micro tone="plum">
          {declined
            ? "Not this time"
            : asked
              ? `${first} wants to try this`
              : `Waiting for ${first}`}
        </Micro>
      </div>
      <Title size="display" className="mt-2">
        {c.title}
      </Title>
      <p className="m-0 mt-1.5 text-support font-semibold text-stone">{meta}</p>
      <ul
        aria-label="A look at the days"
        className="m-0 mt-4 flex list-none flex-col gap-1.5 rounded-input bg-paper p-3.5 text-[15px] leading-snug text-ink"
      >
        {preview.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      {declined ? (
        <Para className="mt-4">
          {asked ? "You said not now." : `${first} said not now.`} It&rsquo;s kept here, and nothing
          is running.
        </Para>
      ) : asked ? (
        <section
          aria-label={`${first} wants to try this`}
          className="mt-5 flex flex-col gap-3 pebble p-[22px]"
        >
          <h2 className="m-0 font-text text-section text-ink">{first} wants to try this</h2>
          <Para>Say yes and Day 1 opens for the two of you. Not now is fine too.</Para>
          <div className="flex flex-col gap-1">
            <Button loading={respond.isPending} onClick={() => answer(true)}>
              Yes, let&rsquo;s
            </Button>
            <Button variant="text" disabled={respond.isPending} onClick={() => answer(false)}>
              Not now
            </Button>
          </div>
        </section>
      ) : (
        <section className="mt-5 flex flex-col gap-3 pebble p-[22px]">
          <h2 className="m-0 font-text text-section text-ink">Waiting for {first}</h2>
          <Para>
            They have been asked. It begins once they say yes, and you&rsquo;ll see it here.
          </Para>
          <div>
            <Button variant="secondary" loading={withdraw.isPending} onClick={takeBack}>
              Withdraw
            </Button>
          </div>
        </section>
      )}
    </Main>
  );
}

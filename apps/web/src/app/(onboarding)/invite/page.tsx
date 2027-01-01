"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { SafeTop } from "@/components/layout/screen";
import { Button, LinkButton, Micro, Para, Sheet, Title, TopBar } from "@/components/ui/kit";
import { Bottom } from "@/components/ui/onboarding-bits";
import { useCouple, useRegenerateInvite } from "@/features/couple/hooks";
import { isApiError } from "@/lib/api/errors";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { formatInviteCode } from "@/lib/invite-code";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { before, useTrail } from "@/lib/store/trail";

/** While waiting, ask the API again this often, so the screen notices the join. */
const POLL_MS = 10_000;

export default function InvitePartnerPage() {
  const { bar } = useGoBack(routes.home);
  // Going back into signup would only bounce straight here again.
  const fromSignup = useTrail((s) => before(s.paths, routes.invite)) === routes.couple();
  const [confirming, setConfirming] = useState(false);
  const couple = useCouple();
  const regenerate = useRegenerateInvite();
  const router = useRouter();
  const code = couple.data?.invite_code ? formatInviteCode(couple.data.invite_code) : "•••-•••";
  const [copied, setCopied] = useState(false);

  const partner = couple.data?.partner?.display_name;
  const refetch = couple.refetch;
  useEffect(() => {
    if (partner) return;
    const timer = setInterval(() => void refetch(), POLL_MS);
    return () => clearInterval(timer);
  }, [partner, refetch]);
  // Nothing to invite anyone to yet (an old link, a space that has ended).
  const noSpace = isApiError(couple.error) && couple.error.code === "couple_not_found";
  useEffect(() => {
    if (partner) router.replace(routes.home);
    else if (noSpace) router.replace(routes.couple());
  }, [partner, noSpace, router]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };
  const newCode = () =>
    regenerate.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        notify("New code ready. Send this one instead.");
      },
    });
  const share = async () => {
    const data = {
      title: "Amorae",
      text: `Join me on Amorae, our private space. Invitation code: ${code}`,
      url: `${location.origin}${routes.join({ code })}`,
    };
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        /* cancelled */
      }
    } else copy();
  };
  return (
    <>
      <SafeTop />
      {fromSignup ? <TopBar back="Home" backHref={routes.home} /> : <TopBar {...bar} />}
      <div className="flex grow flex-col gap-6 px-6 pt-3">
        <div className="flex flex-col gap-2">
          {fromSignup ? <Micro>Step 3 of 3</Micro> : null}
          <Title>Invite your partner</Title>
          <Para>Send this to one person. It works once, and expires in 7 days.</Para>
        </div>
        <div className="flex flex-col items-center gap-1.5 pebble px-[22px] pb-4 pt-7">
          <div className="text-support font-semibold text-stone">Your invitation code</div>
          <div className="tabular text-[30px] font-semibold tracking-[0.14em]" data-selectable>
            {code}
          </div>
          <Button
            variant="text"
            icon={copied ? "check" : "copy"}
            onClick={copy}
            className="w-auto px-4"
          >
            {copied ? "Copied" : "Copy code"}
          </Button>
          {/* Regenerating invalidates the old code immediately, so ask first. */}
          <Button variant="text" onClick={() => setConfirming(true)} className="w-auto px-4">
            New code
          </Button>
        </div>
        <div role="status" className="flex items-center gap-2.5 text-support text-stone">
          <span className="h-2 w-2 shrink-0 animate-breathe rounded-full bg-amber" />
          Waiting for your partner to join. This screen moves on by itself when they do.
        </div>
      </div>
      <Bottom>
        <Button icon="share" onClick={share}>
          Share invitation
        </Button>
        {/* Opened from inside the app, the top bar already leads back. */}
        {fromSignup ? (
          <LinkButton href={routes.install} variant="text">
            Continue without them for now
          </LinkButton>
        ) : null}
      </Bottom>
      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Get a new code?"
        labelledBy="new-code-h"
      >
        <Para>The code you already sent will stop working.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={newCode} loading={regenerate.isPending}>
            Get a new code
          </Button>
          <Button variant="text" onClick={() => setConfirming(false)}>
            Keep this one
          </Button>
        </div>
      </Sheet>
    </>
  );
}

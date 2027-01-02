"use client";

import { useEffect, useRef, useState } from "react";

import { Button, Para, Row, Sheet } from "@/components/ui/kit";
import { useCouple } from "@/features/couple/hooks";
import { isApiError } from "@/lib/api/errors";
import { closeCard, isClosed } from "@/lib/drafts";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { assistWrites } from "./api";
import { useSharedAssist } from "./hooks";
import { names } from "./notice";

// Some help reads what the two of them have already written, so it waits for a
// yes from both. Either can stop it in Settings.

/** The API holding something back until both have agreed. */
export const needsBoth = (e: unknown) => isApiError(e) && e.code === "ai_not_agreed";

const usePartner = () => useCouple().data?.partner?.display_name.split(" ")[0] ?? "your partner";

/** What is read and where it goes, and this person's yes; then the wait for the other's. */
export function SharedNotice({ onReady }: { onReady?: () => void }) {
  const shared = useSharedAssist();
  const status = shared.data;
  const partner = usePartner();
  const agree = useWrite(assistWrites.agreeShared);
  const ready = Boolean(status?.mine && status.partner);
  // The yes that completes it, given while this is open, carries on with what
  // they came for. One that was there already doesn't: asking again by itself
  // could go round for ever if the API and this copy disagreed.
  const waiting = useRef(false);
  useEffect(() => {
    if (status && !ready) waiting.current = true;
    if (!ready || !waiting.current) return;
    waiting.current = false;
    onReady?.();
  }, [status, ready, onReady]);

  if (!status?.on) return null;
  if (ready)
    return onReady ? (
      <Button loading={shared.isFetching} onClick={onReady}>
        You’ve both said yes. Carry on
      </Button>
    ) : null;
  if (status.mine)
    return (
      <div role="status" className="flex flex-col gap-1">
        <Para>You’ve said yes. Now it needs {partner}’s.</Para>
        <Para size="support">
          {partner} will see this on their Home, and in Settings under “AI for the two of you”.
        </Para>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <Para>
        {status.partner ? `${partner} has said yes. ` : ""}This only works if an AI service outside
        Amorae reads some of what you’ve both written. It goes to {names(status.sent_to)}.
      </Para>
      <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-support text-stone">
        <li>
          Prayer ideas: recent prayers and requests, plans, goals, challenges and what you ask for
        </li>
        <li>Challenge ideas: past challenges, ideas you passed on, goals and what you ask for</li>
        <li>Guesses: the day’s question, answers and guesses</li>
        <li>Your year: short lines from answers, notes and journal entries</li>
      </ul>
      <Para size="support">
        We don’t attach your names, but a name you wrote in the words stays in them. Photos and
        letters are never sent. It starts once you’ve both said yes, and either of you can stop it
        in Settings.
      </Para>
      <Button
        loading={agree.isPending}
        onClick={() => agree.mutate(status.notice, { onError: (e) => notify(readableMessage(e)) })}
      >
        That’s OK with me
      </Button>
    </div>
  );
}

/** The ask in a sheet of its own, for where there is only room for a line. */
export function SharedSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="AI for the two of you" labelledBy="shared-ai-h">
      <div className="flex flex-col gap-4 pb-2">
        <SharedNotice onReady={onClose} />
      </div>
    </Sheet>
  );
}

/**
 * On Home until it is answered or put away, since nobody goes looking in
 * Settings for something they haven't been told about.
 */
export function SharedCard() {
  const status = useSharedAssist().data;
  const partner = usePartner();
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(() => isClosed(CARD));
  // Their yes takes the card away, but not before they read what comes next.
  if (!status?.on || (!open && (status.mine || closed))) return null;
  return (
    <section
      aria-labelledby="shared-card-h"
      className="pebble mt-6 flex flex-col items-start gap-3 p-[22px]"
    >
      <h2 id="shared-card-h" className="m-0 font-text text-section">
        {status.partner ? `${partner} turned on AI. Will you?` : "Want help with ideas?"}
      </h2>
      <Para>
        AI can suggest prayers and challenges that suit the two of you. It’s off until you both say
        yes.
      </Para>
      <div className="flex w-full flex-wrap items-center gap-x-5">
        <Button className="!w-auto px-6" onClick={() => setOpen(true)}>
          See how it works
        </Button>
        <Button
          variant="text"
          className="!w-auto"
          onClick={() => {
            closeCard(CARD);
            setClosed(true);
          }}
        >
          Not now
        </Button>
      </div>
      {open && <SharedSheet onClose={() => setOpen(false)} />}
    </section>
  );
}
const CARD = "shared-ai";

/** Together's line for it: always there, and says where it has got to. */
export function SharedRow() {
  const status = useSharedAssist().data;
  const partner = usePartner();
  const [open, setOpen] = useState(false);
  if (!status?.on) return null;
  const both = status.mine && status.partner;
  return (
    <>
      <Row
        title="AI for the two of you"
        sub={
          both
            ? "On. Turn it off any time in Settings"
            : status.mine
              ? `Waiting for ${partner} to say yes`
              : status.partner
                ? `${partner} has said yes. Will you?`
                : "Help with prayers and challenges. Off for now"
        }
        {...(both ? { href: routes.settings } : { onClick: () => setOpen(true) })}
      />
      {open && <SharedSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** Where a reading of the guesses would be, until both have agreed to one. */
export function SharedLine() {
  const status = useSharedAssist().data;
  const partner = usePartner();
  const [open, setOpen] = useState(false);
  if (!status?.on) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <Para size="support" className="m-0 text-stone">
        {status.mine
          ? `How close you came shows once ${partner} says yes too, in Settings.`
          : "AI can say how close you came."}
      </Para>
      {!status.mine && (
        <Button
          variant="text"
          className="-ml-3 self-start px-3 !w-auto"
          onClick={() => setOpen(true)}
        >
          Take a look
        </Button>
      )}
      {open && <SharedSheet onClose={() => setOpen(false)} />}
    </div>
  );
}

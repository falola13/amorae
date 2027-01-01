"use client";

import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { useState } from "react";

import { Main } from "@/components/layout/screen";
import {
  BareTextarea,
  Button,
  ComposeBar,
  EmptyState,
  Para,
  Sheet,
  Skeleton,
  TopBar,
} from "@/components/ui/kit";
import { writableFromLabel } from "@/features/birthday/derive";
import { useBirthday, useWriteBirthdayLetter } from "@/features/birthday/hooks";
import { useCouple } from "@/features/couple/hooks";
import { isApiError } from "@/lib/api/errors";
import { weekdayDate } from "@/lib/dates";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

const MAX = 6000;

/**
 * Writing the birthday letter. Plain paper, a salutation, a signature — and
 * a plain statement of when they can open it, and that until then they
 * won't know it is there, since that is what a person writing one most
 * wants to be sure of.
 */
export default function BirthdayLetterPage() {
  const birthdays = useBirthday();
  const couple = useCouple();
  const write = useWriteBirthdayLetter();
  const partner = birthdays.data?.partner ?? null;
  // null until the person types: until then the draft is whatever is kept.
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const me = couple.data?.me.display_name.split(" ")[0] ?? "";
  const first = partner?.first_name ?? couple.data?.partner?.display_name.split(" ")[0] ?? "them";
  const kept = partner?.letter?.text ?? "";
  const draft = text ?? kept;
  const dirty = draft.trim() !== kept.trim();
  const { goBack: leave, bar } = useGoBack(routes.birthday());
  const back = (
    <Button variant="secondary" onClick={leave}>
      Go back
    </Button>
  );
  useAskBeforeBack(dirty, () => setLeaving(true));

  const keep = () => {
    if (!draft.trim()) {
      setError("Write a little before you seal it.");
      return;
    }
    setError(null);
    write.mutate(draft, {
      onSuccess: leave,
      onQueued: leave,
      onError: (err) =>
        setError(
          // The server's refusals are already in words for this screen:
          // too early, already opened, or no birthday saved.
          isApiError(err)
            ? (err.fields?.text ?? err.message)
            : "That didn’t go through. Try again in a moment.",
        ),
    });
  };

  if (!partner) {
    return (
      <>
        <TopBar {...bar} />
        <Main>
          {birthdays.isPending ? (
            <div className="pt-6">
              <Skeleton lines={5} />
            </div>
          ) : (
            <EmptyState
              as="h1"
              ghost="lines"
              title="No letter to write yet"
              text={
                couple.data?.partner
                  ? `Once ${first} adds their birthday, you can write them a letter here.`
                  : "Once your partner is here, you can write them a birthday letter."
              }
              cta={back}
            />
          )}
        </Main>
      </>
    );
  }

  if (!partner.writable) {
    return (
      <>
        <TopBar {...bar} />
        <Main>
          <EmptyState
            as="h1"
            ghost="lines"
            title={partner.days_until === 0 ? "It’s theirs now" : "Not time yet"}
            text={
              partner.days_until === 0
                ? `Your letter has opened now. It’s ${first}’s.`
                : `You can write ${first}’s birthday letter from ${writableFromLabel(partner)}.`
            }
            cta={back}
          />
        </Main>
      </>
    );
  }

  return (
    <>
      <ComposeBar
        onCancel={() => (dirty ? setLeaving(true) : leave())}
        label={partner.letter ? "Your letter" : `A letter to ${first}`}
        done="Seal it"
        onDone={keep}
        busy={write.isPending}
      />
      <Main className="pb-8">
        <Para size="support" className="pt-3 text-center">
          Sealed until {partner.days_until === 1 ? "tomorrow" : weekdayDate(partner.on)}. {first}{" "}
          won&rsquo;t see it, or know it&rsquo;s there, until the morning of their birthday.
        </Para>
        <div className="pebble mt-4 px-5 pb-6 pt-5">
          <p className="m-0 font-text text-[24px] font-normal italic leading-[32px] text-plum-dark">
            Dear {first},
          </p>
          <BareTextarea
            label={`Your letter to ${first}`}
            hideLabel
            autoFocus
            value={draft}
            maxLength={MAX}
            placeholder="What this year of them was, what you see in them, what you hope for the next…"
            onChange={(e) => setText(e.target.value)}
            error={error ?? undefined}
            className="min-h-[50dvh] font-text text-[18px] leading-[1.7]"
          />
          <p className="m-0 mt-2 text-right font-text text-[22px] italic leading-[32px] text-plum">
            with love, {me}
          </p>
        </div>
        {draft.length > MAX - 400 ? (
          <Para size="support" className="mt-2 text-right">
            {MAX - draft.length} characters left
          </Para>
        ) : null}
      </Main>

      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave without sealing it?"
        labelledBy="birthday-letter-leave-h"
      >
        <Para>What you&rsquo;ve written since you last sealed it won&rsquo;t be saved.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={() => setLeaving(false)}>Keep writing</Button>
          <Button variant="text" onClick={leave}>
            Leave
          </Button>
        </div>
      </Sheet>
    </>
  );
}

"use client";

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
import { useCouple } from "@/features/couple/hooks";
import { opensWhen } from "@/features/newyear/derive";
import { useNewYear, useWriteNewYearLetter } from "@/features/newyear/hooks";
import { isApiError } from "@/lib/api/errors";
import { clearDraft, readDraft, writeDraft } from "@/lib/drafts";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { routes } from "@/lib/routes";

const MAX = 6000;
const DRAFT = "new-year-letter";

interface Draft {
  year: number;
  text: string;
}

/**
 * Writing the New Year letter. The anniversary's paper, and the same plain
 * statement of when the other one can open it. What is typed is kept on the
 * phone as it is typed: a letter is too long to lose to a locked screen.
 */
export default function NewYearLetterPage() {
  const newYear = useNewYear();
  const couple = useCouple();
  const write = useWriteNewYearLetter();
  const n = newYear.data;
  const s = n?.season;
  const [saved] = useState(() => readDraft<Draft>(DRAFT));
  // null until the person types: until then the draft is what was left unsent, or what is kept.
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const me = couple.data?.me.display_name.split(" ")[0] ?? "";
  const partner = couple.data?.partner?.display_name.split(" ")[0] ?? "them";
  const kept = n?.mine?.text ?? "";
  // Last year's unsent draft is not this year's letter.
  const unsent = saved && s && saved.year === s.year ? saved.text : null;
  const draft = text ?? unsent ?? kept;
  const dirty = draft.trim() !== kept.trim();
  const pickedUp = text === null && unsent !== null && dirty;
  const { goBack, bar } = useGoBack(routes.newYear);
  const leave = () => {
    clearDraft(DRAFT);
    goBack();
  };
  useAskBeforeBack(dirty, () => setLeaving(true));

  const keep = () => {
    if (!draft.trim()) {
      setError("Write a little before you keep it.");
      return;
    }
    setError(null);
    write.mutate(draft, {
      onSuccess: leave,
      onQueued: leave,
      onError: (err) =>
        setError(
          isApiError(err)
            ? (err.fields?.text ?? err.message)
            : "That didn’t go through. Try again in a moment.",
        ),
    });
  };

  if (!n) {
    return (
      <>
        <TopBar {...bar} />
        <Main>
          <div className="pt-6">
            {newYear.isError ? (
              <Para>There&rsquo;s no letter to write just now.</Para>
            ) : (
              <Skeleton lines={5} />
            )}
          </div>
        </Main>
      </>
    );
  }

  if (!s) {
    return (
      <>
        <TopBar {...bar} />
        <Main>
          <EmptyState
            as="h1"
            ghost="lines"
            title="Not time yet"
            text="New Year letters are written from 26 December to 14 January."
            cta={
              <Button variant="secondary" onClick={goBack}>
                Go back
              </Button>
            }
          />
        </Main>
      </>
    );
  }

  const open = s.days_until === 0;
  return (
    <>
      <ComposeBar
        onCancel={() => (dirty ? setLeaving(true) : leave())}
        label={n.mine ? "Your letter" : `A letter to ${partner}`}
        done={open ? "Give it" : "Seal it"}
        onDone={keep}
        busy={write.isPending}
      />
      <Main className="pb-8">
        <Para size="support" className="pt-3 text-center">
          {open
            ? `${partner} can read it as soon as you give it.`
            : `Sealed until ${opensWhen(s)}. ${partner} will only know something is waiting.`}
        </Para>
        {pickedUp ? (
          <Para size="support" className="mt-1 text-center">
            Picked up where you left off.
          </Para>
        ) : null}
        <div className="mt-4 pebble bg-letter bg-position-[0_20px] px-5 pb-6 pt-5">
          <p className="m-0 font-serif text-[26px] font-medium italic leading-[32px] text-plum-dark">
            Dear {partner},
          </p>
          <BareTextarea
            label={`Your letter to ${partner}`}
            hideLabel
            autoFocus
            value={draft}
            maxLength={MAX}
            placeholder={`What ${s.year - 1} was, what you are thankful for, what you hope for the two of you in ${s.year}…`}
            onChange={(e) => {
              setText(e.target.value);
              writeDraft(DRAFT, { year: s.year, text: e.target.value } satisfies Draft);
            }}
            error={error ?? undefined}
            className="min-h-[50dvh] text-[17px] leading-[32px]"
          />
          <p className="m-0 mt-2 text-right font-serif text-[24px] italic leading-[32px] text-plum">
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
        title="Leave without keeping it?"
        labelledBy="new-year-letter-leave-h"
      >
        <Para>What you&rsquo;ve written since you last kept it won&rsquo;t be saved.</Para>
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

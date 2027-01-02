"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Icon } from "@/components/icons";
import { Alert } from "@/components/ui/kit";
import { SharedNotice, needsBoth } from "@/features/assist/shared";
import { useCouple } from "@/features/couple/hooks";
import { readableMessage } from "@/lib/query/client";
import { keys } from "@/lib/query/keys";
import { useAskForIdea, useChallengeSuggestion } from "../hooks";
import { IdeaSheet } from "./idea-sheet";

/** "Ask for an idea" in the library: one made up for the two of you, in the same sheet Home
 *  uses. If one is already waiting it opens that, so a tap never spends a new one by accident. */
export function IdeaEntry() {
  const qc = useQueryClient();
  const couple = useCouple();
  const current = useChallengeSuggestion();
  const ask = useAskForIdea();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const partner = couple.data?.partner?.display_name.split(" ")[0] ?? "them";
  const waiting = current.data ?? null;

  const go = () => {
    setError(null);
    setAsking(false);
    if (waiting) {
      setOpen(true);
      return;
    }
    ask.mutate(undefined, {
      onSuccess: (idea) => {
        qc.setQueryData(keys.challengeSuggestion, idea);
        setOpen(true);
      },
      onError: (e) => (needsBoth(e) ? setAsking(true) : setError(readableMessage(e))),
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={go}
        disabled={ask.isPending}
        aria-busy={ask.isPending || undefined}
        className="press flex min-h-[62px] w-full items-center gap-3.5 border-y border-line text-left text-ink disabled:opacity-55"
      >
        <Icon name="heart" size={22} className="text-stone" />
        <span className="flex grow flex-col">
          <span className="text-[16px] font-semibold">Ask for an idea</span>
          <span className="text-support text-stone">
            {ask.isPending
              ? "Thinking of one for you two…"
              : waiting
                ? "One is waiting for you."
                : "Something made up for the two of you."}
          </span>
        </span>
        <Icon name="right" size={18} className="text-stone" />
      </button>
      {asking ? (
        <div className="mt-4">
          <SharedNotice onReady={go} />
        </div>
      ) : null}
      {error ? (
        <div className="mt-2">
          <Alert message={error} />
        </div>
      ) : null}
      <IdeaSheet idea={waiting} open={open} onClose={() => setOpen(false)} partner={partner} />
    </>
  );
}

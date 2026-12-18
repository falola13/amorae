"use client";

import { useEffect, useState } from "react";

import { Icon } from "@/components/icons";
import { Micro } from "@/components/ui/kit";
import { IdeaSheet } from "@/features/together/components/idea-sheet";
import { useChallengeSuggestion } from "@/features/together/hooks";
import { categoryName, ideaSeen, markIdeaSeen } from "@/features/together/ideas";
import { usePrefs } from "@/features/settings/hooks";

/**
 * The idea for the two of you: it opens as a sheet once on this device, and if you close it
 * undecided it stays as a quiet card that opens it again. Someone who has switched ideas off
 * gets neither (the library's "Ask for an idea" is still theirs to use).
 */
export function HomeIdea({ partner }: { partner: string }) {
  const prefs = usePrefs();
  const idea = useChallengeSuggestion();
  const current = idea.data ?? null;
  const wanted = prefs.data?.challenge_ideas !== false && prefs.data !== undefined;
  // Which idea is open, and which one has had its automatic opening. Keyed by id, so a rewrite
  // after "Ask for a change" (same id) does not pop it up a second time.
  const [openId, setOpenId] = useState<string | null>(null);
  const [autoId, setAutoId] = useState<string | null>(null);

  // Opened during render rather than in an effect: it is a reaction to the idea arriving, and
  // setting it here avoids a frame with the card showing and the sheet not yet up.
  if (current && wanted && autoId !== current.id && !ideaSeen(current.id)) {
    setAutoId(current.id);
    setOpenId(current.id);
  }
  // Remember it once it has been shown, so the next visit shows the card instead.
  useEffect(() => {
    if (autoId) markIdeaSeen(autoId);
  }, [autoId]);

  if (!current || !wanted) return null;
  const open = openId === current.id;
  return (
    <>
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpenId(current.id)}
          aria-label={`An idea for you two: ${current.title}. Open it.`}
          className="press mt-5 flex w-full animate-rise items-center gap-3 rounded-[20px] bg-paper px-4 py-3.5 text-left"
        >
          <span className="flex min-w-0 grow flex-col gap-0.5">
            <Micro>An idea for you two</Micro>
            <span className="truncate font-text text-bodylg text-ink">{current.title}</span>
            <span className="text-support text-stone">{categoryName(current.category)}</span>
          </span>
          <Icon name="right" size={18} className="shrink-0 text-stone" />
        </button>
      )}
      <IdeaSheet
        idea={current}
        open={open}
        onClose={() => setOpenId(null)}
        partner={partner.split(" ")[0]}
      />
    </>
  );
}

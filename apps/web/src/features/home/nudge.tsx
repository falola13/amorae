"use client";

import { useState } from "react";

import { Icon } from "@/components/icons";
import { Spinner } from "@/components/ui/kit";
import { nudgeLine } from "@/features/notifications/derive";
import { useNudge } from "@/features/together/hooks";
import { readableMessage } from "@/lib/query/client";

/**
 * One tap, no message, nothing to reply to. It says what happened in place
 * rather than as a toast, including the refusals — that they are asleep, or
 * that today's three are spent — because those are the answer, not errors.
 */
export function Nudge({
  partner,
  received,
}: {
  partner: string;
  received: { count: number; last: Date } | null;
}) {
  const nudge = useNudge();
  const [said, setSaid] = useState<string | null>(null);
  const first = partner.split(" ")[0];

  return (
    <div className="mt-4 flex flex-col items-start gap-2.5">
      {received ? (
        <p className="m-0 text-support text-stone" role="status">
          {nudgeLine(first, received.count, received.last)}
        </p>
      ) : null}
      {said ? (
        <p className="m-0 flex min-h-11 items-center text-support text-stone" role="status">
          {said}
        </p>
      ) : (
        <button
          type="button"
          disabled={nudge.isPending}
          onClick={() =>
            nudge.mutate(undefined, {
              onSuccess: ({ left }) =>
                setSaid(
                  `${first} will know you were thinking of them. ${
                    left === 0 ? "That was today’s last." : `${left} more today.`
                  }`,
                ),
              onError: (e) => setSaid(readableMessage(e)),
            })
          }
          className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-left text-[15px] font-semibold text-plum shadow-lift"
        >
          {nudge.isPending ? <Spinner /> : <Icon name="heart" size={18} className="shrink-0" />}
          {/* What the tap does, in full: it sends something. */}
          {received ? "Send one back" : `Tell ${first} you’re thinking of them`}
        </button>
      )}
    </div>
  );
}

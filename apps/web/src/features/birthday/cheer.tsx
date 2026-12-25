"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/kit";
import { OnTop } from "@/features/anniversary/celebrate";
import { readableMessage } from "@/lib/query/client";
import { useBirthdayCheer } from "./hooks";

/**
 * A moment, not a party: the page dims to its own linen, "Happy birthday"
 * is set large in the serif, and underneath, once known, what happened to
 * the cheer. Closes itself, or on a tap. With reduced motion it simply
 * appears (the stylesheet stops every animation).
 */
function CheerMoment({
  first,
  said,
  onDone,
}: {
  first: string;
  said: string | null;
  onDone: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onDone, 4200);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onDone]);

  return (
    <OnTop>
      <button
        type="button"
        onClick={onDone}
        aria-label="Close"
        className="fixed inset-0 z-[55] flex animate-fade flex-col items-center justify-center px-8 text-center"
        style={{ background: "color-mix(in srgb, var(--color-bg) 94%, transparent)" }}
      >
        <span className="animate-occasion-1 text-[12px] font-semibold uppercase tracking-[0.2em] text-stone">
          To {first}
        </span>
        <span className="mt-3 animate-occasion-2 font-text text-[48px] font-light italic leading-[1.05] tracking-[-0.02em] text-ink">
          Happy birthday.
        </span>
        <span role="status" className="mt-6 min-h-5 text-support text-stone">
          {said}
        </span>
      </button>
    </OnTop>
  );
}

/**
 * The birthday cheer: a nudge in the day's own words ("Happy birthday."),
 * from the same allowance as any nudge. In a preview nothing is sent and a
 * line says so. `layer` renders the moment.
 */
export function useCheer({ first, preview = false }: { first: string; preview?: boolean }) {
  const cheer = useBirthdayCheer();
  const [moment, setMoment] = useState<{ said: string | null } | null>(null);
  const close = useCallback(() => setMoment(null), []);

  const send = () => {
    if (preview) {
      setMoment({ said: `In the preview, nothing is sent to ${first}.` });
      return;
    }
    setMoment({ said: null });
    cheer.mutate(undefined, {
      onSuccess: () => setMoment({ said: `${first} will see it from you.` }),
      onError: (e) => setMoment({ said: readableMessage(e) }),
    });
  };

  const layer = moment ? <CheerMoment first={first} said={moment.said} onDone={close} /> : null;
  return { send, busy: cheer.isPending, layer };
}

/** The button itself, for wherever the partner's birthday shows. */
export function CheerButton({
  first,
  preview = false,
  className,
}: {
  first: string;
  preview?: boolean;
  className?: string;
}) {
  const cheer = useCheer({ first, preview });
  return (
    <div className={className}>
      <Button icon="cake" loading={cheer.busy} onClick={cheer.send}>
        Send a birthday cheer
      </Button>
      {cheer.layer}
    </div>
  );
}

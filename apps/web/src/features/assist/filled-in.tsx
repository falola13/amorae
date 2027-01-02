"use client";

import { Button, Para } from "@/components/ui/kit";

/** Over a form that an idea filled in: whose work it is now, and the way out if it guessed wrong. */
export function FilledIn({ other, onOther }: { other: string; onOther?: () => void }) {
  return (
    <div className="flex flex-col items-start gap-1 rounded-card bg-surface px-5 py-4 ring-1 ring-inset ring-line">
      <Para size="support">Filled in from your idea. Check it, then change anything you like.</Para>
      {onOther && (
        <Button variant="text" onClick={onOther} className="!w-auto !px-0">
          {other}
        </Button>
      )}
    </div>
  );
}

"use client";

import { Button, Para } from "@/components/ui/kit";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { notify } from "@/lib/store/toast";
import { assistWrites, type AssistStatus } from "./api";

export const names = (who: string[]) =>
  who.length < 2 ? (who[0] ?? "") : `${who.slice(0, -1).join(", ")} or ${who.at(-1)}`;

/** What is sent and to whom, and the one place to agree to it. */
export function AssistNotice({
  status,
  instead,
  onAgreed,
}: {
  status: AssistStatus;
  /** What to do without it, where there is something. */
  instead?: { label: string; onPick: () => void };
  /** Straight on with what they had asked for. */
  onAgreed?: () => void;
}) {
  const agree = useWrite(assistWrites.agree);
  return (
    <section
      aria-labelledby="assist-notice-h"
      className="flex shrink-0 flex-col gap-3 rounded-card bg-surface p-5 ring-1 ring-inset ring-line"
    >
      <h3 id="assist-notice-h" className="m-0 font-text text-[17px] font-bold">
        Before you use this
      </h3>
      <Para size="support">
        What you type here goes to an AI service outside Amorae: {names(status.sent_to)}. Your names
        are taken out first, but leave out anything you wouldn’t want a stranger to read.
      </Para>
      <Para size="support">
        Letters, photos and dates you’ve already saved are never sent with it. You can turn this off
        in Settings.
      </Para>
      <div className="flex flex-col gap-1">
        <Button
          loading={agree.isPending}
          onClick={() =>
            // A promise, because agreeing takes this notice off the screen.
            agree.mutateAsync(status.notice).then(
              () => onAgreed?.(),
              (e: unknown) => notify(readableMessage(e)),
            )
          }
        >
          That’s OK with me
        </Button>
        {instead && (
          <Button variant="text" onClick={instead.onPick}>
            {instead.label}
          </Button>
        )}
      </div>
    </section>
  );
}

export const AssistReminder = ({ status }: { status: AssistStatus }) => (
  <p className="m-0 text-support text-stone">
    Goes to {names(status.sent_to)}, without your names. Leave out anything private.
  </p>
);

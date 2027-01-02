"use client";

import { useState } from "react";

import { Button } from "@/components/ui/kit";
import { Area } from "@/features/studio/editor/controls";
import { iso } from "@/lib/dates";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { useOnline } from "@/lib/query/offline";
import { today } from "@/lib/today";
import { assistWrites, type Idea } from "./api";
import { useAssist } from "./hooks";
import { localIdea } from "./local";
import { AssistNotice, AssistReminder } from "./notice";

/** One line about what someone has in mind, turned into a form to check. */
export function Describe({ canMake, onIdea }: { canMake: boolean; onIdea: (idea: Idea) => void }) {
  const status = useAssist().data;
  const online = useOnline();
  const ask = useWrite(assistWrites.suggest);
  const [line, setLine] = useState("");
  const [asking, setAsking] = useState(false);
  const helped = Boolean(status?.on && online);
  const empty = !/\p{L}/u.test(line);

  const here = () => onIdea(localIdea(line, iso(today()), canMake));
  const go = () => {
    if (empty) return;
    if (!helped) return here();
    if (!status?.agreed) return setAsking(true);
    send();
  };
  const send = () =>
    ask.mutate(line, {
      // Nowhere to make a surprise, so it is something to put on the calendar.
      onSuccess: (idea) =>
        onIdea(
          canMake || idea.kind === "plan"
            ? idea
            : { ...localIdea(line, iso(today()), false), title: idea.title || line.slice(0, 80) },
        ),
    });

  return (
    <form
      className="flex flex-col gap-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ask.isPending) go();
      }}
    >
      <Area
        label="What do you have in mind?"
        placeholder="Dinner by the water next Friday at 7"
        rows={3}
        max={300}
        value={line}
        disabled={ask.isPending}
        onChange={setLine}
      />
      {asking && status && !status.agreed ? (
        <AssistNotice
          status={status}
          onAgreed={send}
          instead={{ label: "Work it out on this phone", onPick: here }}
        />
      ) : (
        <>
          {helped && status?.agreed ? (
            <AssistReminder status={status} />
          ) : (
            <p className="m-0 text-support text-stone">
              We’ll fill in what we can. You check it before anything is saved.
            </p>
          )}
          {ask.isError && (
            <div role="alert" className="flex flex-col gap-1">
              <p className="m-0 text-support text-red">{readableMessage(ask.error)}</p>
              <Button variant="text" onClick={here}>
                Work it out on this phone
              </Button>
            </div>
          )}
          <Button type="submit" loading={ask.isPending} disabled={empty}>
            {ask.isPending ? "Working it out" : "Fill it in"}
          </Button>
        </>
      )}
    </form>
  );
}

"use client";

import { useId, useState } from "react";

import { Button, Segmented, Sheet } from "@/components/ui/kit";
import { Area, Small } from "@/features/studio/editor/controls";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { useOnline } from "@/lib/query/offline";
import { assistWrites, type WordsAsk } from "./api";
import { useAssist } from "./hooks";
import { AssistNotice, AssistReminder } from "./notice";

/**
 * A way past an empty page: a few notes, and a first draft to change. It only
 * ever adds under what is already there.
 */
export function DraftWords({
  kind,
  value,
  onChange,
}: {
  kind: WordsAsk["kind"];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = useAssist().data;
  if (!status?.words) return null;
  return (
    <div>
      <Small icon="pencil" onClick={() => setOpen(true)}>
        Help me start
      </Small>
      {open && (
        <DraftSheet
          kind={kind}
          under={value.trim() !== ""}
          onClose={() => setOpen(false)}
          onUse={(text) => {
            onChange(value.trim() ? `${value.trimEnd()}\n\n${text}` : text);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function DraftSheet({
  kind,
  under,
  onClose,
  onUse,
}: {
  kind: WordsAsk["kind"];
  under: boolean;
  onClose: () => void;
  onUse: (text: string) => void;
}) {
  const status = useAssist().data;
  const online = useOnline();
  const ask = useWrite(assistWrites.words);
  const [notes, setNotes] = useState("");
  const [tone, setTone] = useState<WordsAsk["tone"]>("warm");
  const titleId = useId();
  const write = () => ask.mutate({ kind, tone, notes });
  const draft = ask.data?.text;
  return (
    <Sheet
      open
      onClose={onClose}
      title={draft ? "A first draft" : "Help me start"}
      labelledBy={titleId}
      dirty={notes.trim() !== ""}
    >
      {!status ? null : !status.agreed ? (
        <AssistNotice status={status} />
      ) : draft && !ask.isPending ? (
        <div className="flex flex-col gap-4 pb-2">
          <p className="m-0 whitespace-pre-line text-bodylg" aria-live="polite">
            {draft}
          </p>
          <p className="m-0 text-support text-stone">
            A computer wrote this from your notes. Make it sound like you.
          </p>
          <div className="flex flex-col gap-1">
            <Button onClick={() => onUse(draft)}>
              {under ? "Add it under what I have" : "Use it"}
            </Button>
            <Button variant="text" onClick={ask.reset}>
              Change my notes
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 pb-2">
          <Area
            label={kind === "prayer" ? "What to pray about" : "What do you want to say?"}
            placeholder={
              kind === "prayer"
                ? "Strength for the new job, rest, good friends there"
                : "The way you hum while cooking. How you waited up for me."
            }
            hint="A few real details make it yours."
            rows={4}
            max={600}
            value={notes}
            disabled={ask.isPending}
            onChange={setNotes}
          />
          <Segmented
            label="How it should sound"
            value={tone}
            options={[
              { value: "warm", label: "Warm" },
              { value: "playful", label: "Playful" },
              { value: "tender", label: "Tender" },
            ]}
            onChange={setTone}
          />
          <AssistReminder status={status} />
          {ask.isError && (
            <p role="alert" className="m-0 text-support text-red">
              {readableMessage(ask.error)}
            </p>
          )}
          <Button
            loading={ask.isPending}
            disabled={!online || !/\p{L}/u.test(notes)}
            onClick={write}
          >
            {ask.isPending ? "Writing" : online ? "Write a draft" : "Needs a connection"}
          </Button>
        </div>
      )}
    </Sheet>
  );
}

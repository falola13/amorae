"use client";

import { type ReactNode, useState } from "react";

import { BareTextarea, Button, Para, Segmented, Select, Sheet } from "@/components/ui/kit";
import type { ThemeEntry, ThemeLine } from "@/lib/api/types";
import { notify } from "@/lib/store/toast";
import { ENTRY_MAX, LINE_MAX, pointName } from "./derive";
import {
  useAddEntry,
  useAddLine,
  useDeleteEntry,
  useDeleteLine,
  useUpdateEntry,
  useUpdateLine,
} from "./hooks";

/** Asked before anything written is removed. */
function Removing({
  title,
  text,
  busy,
  onRemove,
  onKeep,
  onClose,
}: {
  title: string;
  text: string;
  busy: boolean;
  onRemove: () => void;
  onKeep: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={title} labelledBy="theme-remove-h">
      <Para>{text}</Para>
      <div className="flex flex-col gap-1">
        <Button
          variant="secondary"
          className="border-red text-red"
          loading={busy}
          onClick={onRemove}
        >
          Remove it
        </Button>
        <Button variant="text" onClick={onKeep}>
          Keep it
        </Button>
      </div>
    </Sheet>
  );
}

const LINE_WORDS = {
  declaration: {
    add: "Add a declaration",
    edit: "Your declaration",
    placeholder: "Something to say aloud, together.",
  },
  prayer: {
    add: "Add a prayer point",
    edit: "Your prayer point",
    placeholder: "What you are asking for this season.",
  },
} as const;

/** Adds a declaration or a prayer point, or changes one of the couple's own. */
export function LineSheet({
  year,
  kind,
  line,
  onClose,
}: {
  year: number;
  kind: ThemeLine["kind"];
  line?: ThemeLine;
  onClose: () => void;
}) {
  const add = useAddLine();
  const update = useUpdateLine();
  const remove = useDeleteLine();
  const [text, setText] = useState(line?.text ?? "");
  const [error, setError] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const words = LINE_WORDS[kind];
  const done = { onSuccess: onClose, onQueued: onClose };

  if (line && removing) {
    return (
      <Removing
        title="Remove this line?"
        text="It goes for both of you. Anything written down as its answer stays in the journal."
        busy={remove.isPending}
        onRemove={() => remove.mutate(line.id, done)}
        onKeep={() => setRemoving(false)}
        onClose={onClose}
      />
    );
  }
  const keep = () => {
    if (!text.trim()) return setError("Write a line first.");
    if (line) update.mutate({ id: line.id, text }, done);
    else add.mutate({ year, kind, text }, done);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      dirty={text !== (line?.text ?? "")}
      title={line ? words.edit : words.add}
      labelledBy="theme-line-h"
    >
      <BareTextarea
        label={words.add}
        hideLabel
        rows={3}
        autoFocus
        maxLength={LINE_MAX}
        placeholder={words.placeholder}
        className="min-h-[90px] text-[19px] leading-[1.5]"
        value={text}
        error={error}
        onChange={(e) => {
          setText(e.target.value);
          setError(undefined);
        }}
      />
      <Para size="support">You both see it, and either of you can change it.</Para>
      <div className="flex flex-col gap-1">
        <Button loading={add.isPending || update.isPending} onClick={keep}>
          {line ? "Save changes" : "Add it"}
        </Button>
        <Button variant="text" onClick={onClose}>
          Not now
        </Button>
        {line ? (
          <Button variant="danger" icon="trash" onClick={() => setRemoving(true)}>
            Remove this line
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}

/** What an entry sheet was opened to write. */
export interface EntryStart {
  kind: ThemeEntry["kind"];
  /** The prayer point that was answered. */
  lineId?: string;
  /** One of the reader's own, to change. */
  entry?: ThemeEntry;
}

const ENTRY_TITLE: Record<ThemeEntry["kind"], string> = {
  reflection: "A reflection",
  answered: "For the journal",
  testimony: "For the journal",
};

/** Writes a reflection, an answered prayer or a testimony, or changes one. */
export function EntrySheet({
  year,
  start,
  prayers,
  partner,
  onClose,
}: {
  year: number;
  start: EntryStart;
  prayers: readonly ThemeLine[];
  partner: string;
  onClose: () => void;
}) {
  const add = useAddEntry();
  const update = useUpdateEntry();
  const remove = useDeleteEntry();
  const { entry } = start;
  const [kind, setKind] = useState(start.kind);
  const [lineId, setLineId] = useState(start.lineId ?? "");
  // A new reflection starts as the writer's own: sharing is a choice, not an accident.
  const [isPrivate, setPrivate] = useState(entry ? entry.private : start.kind === "reflection");
  const [text, setText] = useState(entry?.text ?? "");
  const [error, setError] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const reflecting = kind === "reflection";

  if (entry && removing) {
    return (
      <Removing
        title="Remove this?"
        text={
          entry.private ? "There is no undo." : "It goes for both of you, and there is no undo."
        }
        busy={remove.isPending}
        onRemove={() => remove.mutate(entry.id, { onSuccess: onClose, onQueued: onClose })}
        onKeep={() => setRemoving(false)}
        onClose={onClose}
      />
    );
  }
  const keep = () => {
    if (!text.trim()) return setError("Write a little first.");
    const saved = {
      onSuccess: () => {
        onClose();
        notify(isPrivate ? "Kept, only for you" : "Kept for the two of you");
      },
      onQueued: onClose,
    };
    if (entry) {
      update.mutate({ id: entry.id, text, isPrivate }, saved);
      return;
    }
    add.mutate(
      {
        year,
        entry: {
          kind,
          text,
          private: reflecting && isPrivate,
          line_id: kind === "answered" && lineId ? lineId : null,
        },
      },
      saved,
    );
  };

  let choice: ReactNode = null;
  if (reflecting) {
    choice = (
      <div className="flex flex-col gap-2">
        <Segmented
          label="Who can read it"
          options={[
            { value: "me", label: "Only me" },
            { value: "both", label: "Both of us" },
          ]}
          value={isPrivate ? "me" : "both"}
          onChange={(v) => setPrivate(v === "me")}
        />
        <Para size="support">
          {isPrivate
            ? `${partner} won’t see it, or that you wrote one.`
            : `${partner} can read it as soon as you keep it.`}
        </Para>
      </div>
    );
  } else if (!entry) {
    choice = (
      <>
        <Segmented
          label="Kind of entry"
          options={[
            { value: "answered", label: "Answered" },
            { value: "testimony", label: "Testimony" },
          ]}
          value={kind}
          onChange={setKind}
        />
        {kind === "answered" ? (
          <Select
            label="Which prayer point?"
            name="theme-point"
            value={lineId}
            onChange={(e) => setLineId(e.target.value)}
            options={[
              { value: "", label: "Another prayer" },
              ...prayers.map((p) => ({ value: p.id, label: pointName(p) })),
            ]}
          />
        ) : null}
      </>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      dirty={text !== (entry?.text ?? "")}
      title={ENTRY_TITLE[kind]}
      labelledBy="theme-entry-h"
    >
      {choice}
      <BareTextarea
        label="What you want to keep"
        hideLabel
        rows={5}
        autoFocus
        maxLength={ENTRY_MAX}
        placeholder={
          reflecting
            ? "What this theme is saying to you today."
            : kind === "answered"
              ? "What you asked for, and what happened."
              : "What God has done, in your own words."
        }
        className="min-h-[130px] text-[18px] leading-[1.55]"
        value={text}
        error={error}
        onChange={(e) => {
          setText(e.target.value);
          setError(undefined);
        }}
      />
      <div className="flex flex-col gap-1">
        <Button loading={add.isPending || update.isPending} onClick={keep}>
          {entry ? "Save changes" : "Keep it"}
        </Button>
        <Button variant="text" onClick={onClose}>
          Not now
        </Button>
        {entry ? (
          <Button variant="danger" icon="trash" onClick={() => setRemoving(true)}>
            Remove this
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}

/** One prayer point, opened: what to do with it. */
export function PointSheet({
  point,
  answered,
  onAnswer,
  onEdit,
  onClose,
}: {
  point: ThemeLine;
  answered: boolean;
  onAnswer: () => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={point.title || "Prayer point"} labelledBy="theme-point-h">
      <p className="m-0 font-text text-[19px] leading-[1.5]" data-selectable>
        {point.text}
      </p>
      <div className="flex flex-col gap-1">
        <Button onClick={onAnswer}>
          {answered ? "Write another answer" : "Write how it was answered"}
        </Button>
        {point.ours ? (
          <Button variant="text" onClick={onEdit}>
            Change or remove it
          </Button>
        ) : null}
        <Button variant="text" onClick={onClose}>
          Close
        </Button>
      </div>
    </Sheet>
  );
}

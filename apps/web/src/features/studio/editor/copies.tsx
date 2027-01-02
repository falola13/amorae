"use client";

import { useId, useState } from "react";

import { Button, Checkbox, Field, Para, Sheet } from "@/components/ui/kit";
import { iso, longDateYear } from "@/lib/dates";
import { readableMessage } from "@/lib/query/client";
import { notify } from "@/lib/store/toast";
import { today } from "@/lib/today";
import { useCancelExperience, useDuplicate, useRemoveExperience } from "../hooks";
import { limits } from "../registry";
import type { Draft } from "../schemas";

// The three things that can be done to a whole experience, from the editor or
// from the list of them.

/** The same day a year on, or today if that has somehow gone by. */
export function nextYear(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  // 29 February has no next year; the 28th does.
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  const next = `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  const now = iso(today());
  return next < now ? now : next;
}

export function DuplicateSheet({
  from,
  onClose,
  onDone,
}: {
  from: { id: string; title: string; date: string; timezone: string };
  onClose: () => void;
  onDone: (d: Draft) => void;
}) {
  const copy = useDuplicate();
  const id = useId();
  const [title, setTitle] = useState(from.title);
  const [date, setDate] = useState(() => nextYear(from.date));
  const [photos, setPhotos] = useState(true);
  const [key] = useState(() => crypto.randomUUID());
  return (
    <Sheet open title="Use it again" onClose={onClose} labelledBy={id}>
      <Para size="support">
        A new draft with the same chapters, moved to another day. Nothing that was sent or seen
        comes with it.
      </Para>
      <Field
        label="Title"
        name="copy-title"
        value={title}
        maxLength={limits.title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Field
        label="The new day"
        name="copy-date"
        type="date"
        value={date}
        onChange={(e) => e.target.value && setDate(e.target.value)}
        hint={`It was ${longDateYear(from.date)}.`}
      />
      <Checkbox todo={false} checked={photos} onChange={setPhotos}>
        Bring the photos too
      </Checkbox>
      <Button
        loading={copy.isPending}
        disabled={!title.trim()}
        onClick={() =>
          copy.mutate(
            { id: from.id, title: title.trim(), date, timezone: from.timezone, photos, key },
            { onSuccess: onDone, onError: (e) => notify(readableMessage(e)) },
          )
        }
      >
        Make the copy
      </Button>
    </Sheet>
  );
}

export function StopSheet({
  id: experience,
  revision,
  discovered,
  partner,
  onClose,
  onDone,
}: {
  id: string;
  revision: number;
  discovered: boolean;
  partner: string;
  onClose: () => void;
  onDone: (d: Draft) => void;
}) {
  const cancel = useCancelExperience();
  const id = useId();
  return (
    <Sheet open title="Stop what hasn’t opened?" onClose={onClose} labelledBy={id}>
      <Para>
        {discovered
          ? `${partner} keeps every chapter that has opened. Nothing more will open, and it can’t be started again.`
          : `${partner} won’t know there was ever anything. Your draft stays, and you can schedule it again.`}
      </Para>
      <div className="flex flex-col gap-1">
        <Button
          loading={cancel.isPending}
          onClick={() =>
            cancel.mutate(
              { id: experience, revision },
              { onSuccess: onDone, onError: (e) => notify(readableMessage(e)) },
            )
          }
        >
          Stop it
        </Button>
        <Button variant="text" onClick={onClose}>
          Leave it scheduled
        </Button>
      </div>
    </Sheet>
  );
}

export function DeleteSheet({
  id: experience,
  title,
  scheduled,
  onClose,
  onDone,
}: {
  id: string;
  title: string;
  scheduled: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const remove = useRemoveExperience();
  const id = useId();
  return (
    <Sheet open title="Delete this?" onClose={onClose} labelledBy={id}>
      <Para>
        “{title}” and its photos will be gone for good.
        {scheduled && " It is scheduled, and it won’t be sent."}
      </Para>
      <div className="flex flex-col gap-1">
        <Button
          variant="danger"
          loading={remove.isPending}
          onClick={() =>
            remove.mutate(experience, {
              onSuccess: onDone,
              onError: (e) => notify(readableMessage(e)),
            })
          }
        >
          Delete it
        </Button>
        <Button variant="text" onClick={onClose}>
          Keep it
        </Button>
      </div>
    </Sheet>
  );
}

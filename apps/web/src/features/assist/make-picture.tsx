"use client";

import { useState } from "react";

import { Button, cx } from "@/components/ui/kit";
import { Area, Small } from "@/features/studio/editor/controls";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { useOnline } from "@/lib/query/offline";
import { assistWrites, type PictureAsk } from "./api";
import { useAssist, usePictureOptions } from "./hooks";
import { RequestsLeft } from "./left";
import { AssistNotice, AssistReminder } from "./notice";
import { splitWords } from "./picture-words";

/** A made picture as a file, so it goes the way of any photo from the phone. */
export function fileOf(p: { mime: string; data: string }): File {
  const bytes = Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0));
  return new File([bytes], "picture", { type: p.mime });
}

/** Ones that come out well, to tap instead of starting from nothing. */
const IDEAS = [
  "Roses on a windowsill",
  "A birthday cake",
  "A quiet beach",
  "A field of flowers",
  "City lights",
  "Two coffees",
];
/** The looks that suit most things. The rest wait behind "More looks". */
const EVERYDAY = ["watercolour", "editorial", "film", "gouache", "cut-paper", "old-master"];

/** A picture from a few words, for where there is no photo of it. */
export function MakePicture({
  busy,
  toFront,
  idea,
  onUse,
  onBack,
}: {
  /** It is being added. */
  busy: boolean;
  /** It is for a front page, so words asked for can go on top of it. */
  toFront?: boolean;
  /** Already filled in, to change or to make as it is. */
  idea?: PictureAsk;
  onUse: (file: File, alt: string, words?: string) => void;
  onBack: () => void;
}) {
  const status = useAssist().data;
  const online = useOnline();
  const ask = useWrite(assistWrites.picture);
  const [asked, setAsked] = useState(idea?.scene ?? "");
  const [style, setStyle] = useState(idea?.style ?? EVERYDAY[0]);
  const [all, setAll] = useState(false);
  const options = usePictureOptions(!!status?.pictures && status.agreed);
  const quota = options.data;
  const styles = quota?.styles ?? [];
  const first = idea && !EVERYDAY.includes(idea.style) ? [idea.style, ...EVERYDAY] : EVERYDAY;
  const everyday = first.flatMap((id) => styles.find((s) => s.id === id) ?? []);
  const shown =
    all || everyday.length === 0
      ? [...everyday, ...styles.filter((s) => !everyday.includes(s))]
      : everyday;
  const selected = styles.find((s) => s.id === style) ?? styles[0];
  const exhausted = quota?.remaining === 0;
  if (!status) return null;
  if (!status.agreed)
    return <AssistNotice status={status} instead={{ label: "Back", onPick: onBack }} />;
  const made = ask.data;
  const { scene, words } = splitWords(asked);
  const left = quota && <RequestsLeft left={quota} what="image" />;

  if (made && !ask.isPending)
    return (
      <div className="flex flex-col gap-4 pb-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:${made.mime};base64,${made.data}`}
          alt={scene}
          className="block max-h-[46dvh] w-full rounded-[12px] object-contain"
        />
        {words && (
          <p className="m-0 text-[15px] font-medium">
            {toFront
              ? `“${words}” goes on top of it, where you can change it.`
              : "Add your words beside it. They don’t go in the image itself."}
          </p>
        )}
        <Button
          loading={busy}
          disabled={!online}
          onClick={() => onUse(fileOf(made), scene, toFront ? words || undefined : undefined)}
        >
          Use this image
        </Button>
        <Button variant="text" disabled={busy} onClick={exhausted ? onBack : ask.reset}>
          {exhausted ? "Back" : "Edit description or style"}
        </Button>
        <p className="-mt-2 m-0 text-center text-support text-stone">
          It’s only kept once you use it.
          {!exhausted && " Going back to edit is free. Creating it again uses a request."}
        </p>
        {left}
      </div>
    );

  return (
    <div className="flex flex-col gap-5 pb-2">
      <div className="flex flex-col gap-3">
        <Area
          label="What should the image show?"
          placeholder="A pear tree by a kitchen window"
          hint="Places and things. It can’t draw people."
          rows={2}
          value={asked}
          max={200}
          disabled={ask.isPending}
          onChange={setAsked}
        />
        {words ? (
          <p role="status" className="m-0 rounded-input bg-plum-tint px-3.5 py-3 text-support">
            {toFront
              ? `The image itself has no writing, so it stays clear. We’ll put “${words}” on top of it for you.`
              : "The image itself has no writing. Put those words beside it."}
          </p>
        ) : (
          !asked.trim() && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Ideas to start from">
              {IDEAS.map((idea) => (
                <Small key={idea} onClick={() => setAsked(idea)}>
                  {idea}
                </Small>
              ))}
            </div>
          )
        )}
      </div>

      {selected && (
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className="mb-2 p-0 text-support font-semibold text-stone">
            What should it look like?
          </legend>
          <div className="grid grid-cols-3 gap-2.5">
            {shown.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={selected.id === s.id}
                disabled={ask.isPending}
                onClick={() => setStyle(s.id)}
                className="press flex min-w-0 flex-col gap-1.5 text-left"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/studio/image-styles/${s.id}.webp`}
                  alt=""
                  width={256}
                  height={256}
                  className={cx(
                    "aspect-square h-auto w-full rounded-[12px] object-cover",
                    selected.id === s.id ? "ring-[3px] ring-plum" : "ring-1 ring-edge/40",
                  )}
                />
                <span className="text-[13px] font-semibold leading-tight">{s.label}</span>
              </button>
            ))}
          </div>
          {!all && styles.length > shown.length && (
            <div>
              <Small onClick={() => setAll(true)}>More looks</Small>
            </div>
          )}
        </fieldset>
      )}

      {ask.isError && (
        <p role="alert" className="m-0 text-support text-red">
          {readableMessage(ask.error)}
        </p>
      )}
      {asked.trim() && !scene && (
        <p className="m-0 text-support text-stone">
          Now say what the image should show, like roses on a table.
        </p>
      )}
      {options.isError ? (
        <Button variant="text" disabled={!online} onClick={() => void options.refetch()}>
          Couldn’t check how many you have left. Try again
        </Button>
      ) : (
        left
      )}
      <div className="flex flex-col gap-1">
        <Button
          loading={ask.isPending}
          disabled={!online || !selected || options.isError || exhausted || !/\p{L}/u.test(scene)}
          onClick={() => selected && ask.mutate({ style: selected.id, scene })}
        >
          {ask.isPending
            ? "Creating it. This takes a few seconds"
            : online
              ? "Create the image"
              : "Needs a connection"}
        </Button>
        <Button variant="text" disabled={ask.isPending} onClick={onBack}>
          Back
        </Button>
      </div>
      <AssistReminder status={status} />
    </div>
  );
}

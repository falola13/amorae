"use client";

import { useRef, useState, type ChangeEvent } from "react";

import { Icon } from "@/components/icons";
import { Alert, Button, Field, Para, Sheet, Spinner, SwitchRow, cx } from "@/components/ui/kit";
import type { BirthdayPhoto, SurprisePlan } from "@/lib/api/types";
import { readableMessage } from "@/lib/query/client";
import { CAPTION_MAX, PHOTOS_MAX } from "./derive";
import {
  useAddBirthdayPhoto,
  useCaptionBirthdayPhoto,
  useCloseBirthdayPhoto,
  useRemoveBirthdayPhoto,
} from "./hooks";
import { BirthdaySection, SectionHeading } from "./sections";

/**
 * The writer's photographs for the opening. Kept here rather than in Our
 * story, which the birthday person can open any day.
 */
export function PlanPhotos({ plan, todayIso }: { plan: SurprisePlan; todayIso: string }) {
  const add = useAddBirthdayPhoto();
  const remove = useRemoveBirthdayPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<{ at: number; of: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const photos = plan.photos ?? [];
  const edited = photos.find((p) => p.id === editing);
  const room = PHOTOS_MAX - photos.length;
  const first = plan.first_name;
  const open = todayIso >= plan.birthday;

  // One at a time, so they stay in the order they were picked.
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;
    const taking = picked.slice(0, room);
    setError(null);
    try {
      for (const [i, photo] of taking.entries()) {
        setSending({ at: i + 1, of: taking.length });
        await add.mutateAsync(photo);
      }
      if (picked.length > taking.length) {
        setError(`The opening holds ${PHOTOS_MAX} photos, so the rest were left out.`);
      }
    } catch (err) {
      setError(readableMessage(err));
    } finally {
      setSending(null);
    }
  };

  return (
    <BirthdaySection id="photos">
      <SectionHeading
        kicker="For the opening"
        sub={`Up to ${PHOTOS_MAX} photos. They play after the gift opens. ${
          open ? `${first} can see them now.` : `${first} can’t see them before the day.`
        }`}
      >
        The two of you
      </SectionHeading>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        aria-label="Choose photos for the opening"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => void choose(e)}
      />
      <ul className="m-0 grid list-none grid-cols-3 gap-2.5 p-0 md:grid-cols-4">
        {photos.map((p, i) => {
          const removing = remove.isPending && remove.variables === p.id;
          return (
            <li key={p.id} className="relative aspect-square">
              <button
                type="button"
                disabled={removing}
                onClick={() => setEditing(p.id)}
                aria-label={`Photo ${i + 1}${p.caption ? `, “${p.caption}”` : ""}${
                  p.closing ? ", plays last" : ""
                }. Write on it, or keep it for last`}
                className="press relative block h-full w-full overflow-hidden rounded-[14px] bg-photo p-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
                <img
                  src={p.url}
                  alt=""
                  className={cx("h-full w-full object-cover", removing && "opacity-40")}
                />
                {p.closing ? (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-plum px-2 py-0.5 text-[11px] font-semibold text-surface">
                    Last
                  </span>
                ) : null}
                {p.caption ? (
                  <span className="absolute inset-x-0 bottom-0 truncate bg-[#fbf7f0] px-2 py-1 text-center font-text text-[12px] italic leading-4 text-[#3d322b]">
                    {p.caption}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                aria-label={`Remove photo ${i + 1}`}
                disabled={removing}
                onClick={() => {
                  setError(null);
                  remove.mutate(p.id, { onError: (err) => setError(readableMessage(err)) });
                }}
                className="press absolute right-0 top-0 flex h-11 w-11 items-center justify-center"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-bg text-ink shadow-sm">
                  {removing ? <Spinner /> : <Icon name="x" size={15} />}
                </span>
              </button>
            </li>
          );
        })}
        {room > 0 ? (
          <li className="aspect-square">
            <button
              type="button"
              disabled={sending !== null}
              onClick={() => input.current?.click()}
              className="press pebble flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-[15px] font-semibold text-plum"
            >
              {sending ? <Spinner /> : <Icon name="plus" size={22} />}
              <span role="status">
                {sending ? `Adding ${sending.at} of ${sending.of}` : "Add photos"}
              </span>
            </button>
          </li>
        ) : null}
      </ul>
      {error ? (
        <div className="mt-4">
          <Alert message={error} />
        </div>
      ) : photos.length > 0 ? (
        <Para size="support" className="mt-4">
          {photos.length > 1 ? "They play in this order. " : ""}Tap a photo to write a few words
          under it{photos.length > 1 ? ", or to keep it for last" : ""}. You don&rsquo;t have to:
          one with nothing written plays as a plain print.
        </Para>
      ) : null}
      {edited ? (
        <PhotoSheet
          key={edited.id}
          photo={edited}
          alone={photos.length < 2}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </BirthdaySection>
  );
}

/** One photograph, as the print it will be: the words under it, and whether it plays last. */
function PhotoSheet({
  photo,
  alone,
  onClose,
}: {
  photo: BirthdayPhoto;
  /** The only one, so there is no last to choose. */
  alone: boolean;
  onClose: () => void;
}) {
  const kept = photo.caption ?? "";
  const keptLast = photo.closing ?? false;
  const [text, setText] = useState(kept);
  const [last, setLast] = useState(keptLast);
  const [error, setError] = useState<string | null>(null);
  const caption = useCaptionBirthdayPhoto();
  const close = useCloseBirthdayPhoto();
  const words = text.trim().replace(/\s+/g, " ");
  const fail = (e: unknown) => setError(readableMessage(e));

  const save = () => {
    setError(null);
    const order = () => {
      if (last === keptLast) return onClose();
      close.mutate(
        { id: photo.id, closing: last },
        { onSuccess: onClose, onQueued: onClose, onError: fail },
      );
    };
    if (words === kept) return order();
    caption.mutate(
      { id: photo.id, text: words },
      { onSuccess: order, onQueued: order, onError: fail },
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="This photo"
      labelledBy="birthday-plan-photo-h"
      dirty={words !== kept || last !== keptLast}
    >
      <div className="-mt-1 flex justify-center">
        <div className="relative rotate-[-1.5deg] bg-[#fbf7f0] p-2 pb-9 shadow-[0_18px_34px_-18px_rgba(40,25,15,0.6)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
          <img src={photo.url} alt="" className="block h-auto max-h-[30vh] w-auto max-w-[62vw]" />
          <p className="absolute inset-x-2 bottom-0 m-0 flex h-9 items-center justify-center">
            <span className="line-clamp-2 text-center font-text text-[13px] italic leading-4 text-[#3d322b]">
              {words}
            </span>
          </p>
        </div>
      </div>
      <Field
        label="Words under it (optional)"
        name="photo-caption"
        value={text}
        maxLength={CAPTION_MAX}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        placeholder="Where it was, or what you remember"
        hint={`${CAPTION_MAX - text.length} characters left. Leave it empty for a plain print.`}
        error={error ?? undefined}
      />
      {alone ? null : (
        <div>
          <SwitchRow label="Play this one last" checked={last} onChange={setLast} last />
          <Para size="support">The last photo stays on screen longer than the others.</Para>
        </div>
      )}
      <div className="flex flex-col gap-1 pb-2">
        <Button onClick={save} loading={caption.isPending || close.isPending}>
          Keep it
        </Button>
      </div>
    </Sheet>
  );
}

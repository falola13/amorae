"use client";

import { useRef, useState, type ChangeEvent } from "react";

import { Icon } from "@/components/icons";
import { Alert, Para, Spinner, cx } from "@/components/ui/kit";
import type { SurprisePlan } from "@/lib/api/types";
import { readableMessage } from "@/lib/query/client";
import { PHOTOS_MAX } from "./derive";
import { useAddBirthdayPhoto, useRemoveBirthdayPhoto } from "./hooks";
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
  const photos = plan.photos ?? [];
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
              {/* eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN */}
              <img
                src={p.url}
                alt={`Photo ${i + 1}`}
                className={cx(
                  "h-full w-full rounded-[14px] bg-photo object-cover",
                  removing && "opacity-40",
                )}
              />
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
      ) : photos.length > 1 ? (
        <Para size="support" className="mt-4">
          They play in this order.
        </Para>
      ) : null}
    </BirthdaySection>
  );
}

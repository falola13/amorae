"use client";

import { useRef, useState } from "react";
import {
  useDeleteMemory,
  useMemories,
  useRemovePhoto,
  useUploadPhoto,
} from "@/features/together/hooks";
import { MAX_PHOTO_BYTES } from "@/features/together/writes";
import { MemoryComposer } from "@/features/together/components/memory-composer";
import { MemoryEditSheet } from "@/features/together/components/memory-edit-sheet";
import type { Memory } from "@/lib/api/types";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { longDate, monthName } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { Icon } from "@/components/icons";
import { Main } from "@/components/layout/screen";
import { QueryState } from "@/components/ui/query-state";
import {
  Alert,
  BottomActions,
  Button,
  EmptyState,
  Micro,
  Ornament,
  Para,
  Sheet,
  Skeleton,
  Title,
  TopBar,
} from "@/components/ui/kit";

function RunningHead({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-3 pt-1">
      <Micro>{children}</Micro>
      <span className="h-px grow bg-line" />
    </div>
  );
}

function Photo({ label, src }: { label: string; src?: string }) {
  if (src) {
    return (
      // Cloudinary already serves an optimised image; next/image would just add a redundant hop.
      // eslint-disable-next-line @next/next/no-img-element -- already optimised at the CDN
      <img
        src={src}
        alt={label}
        loading="lazy"
        className="max-h-[440px] w-full rounded-btn bg-photo object-cover"
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={label}
      className="flex h-[132px] items-center justify-center gap-2 rounded-btn bg-photo text-support font-semibold text-stone"
    >
      <Icon name="image" size={18} />
      Photo
    </div>
  );
}

/** A sheet rather than controls on every entry: the page is an album. */
function MomentActions({ memory, onClose }: { memory: Memory | null; onClose: () => void }) {
  const upload = useUploadPhoto();
  const removePhoto = useRemovePhoto();
  const remove = useDeleteMemory();
  const fileInput = useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tooBig, setTooBig] = useState(false);

  const close = () => {
    setConfirming(false);
    setEditing(false);
    setTooBig(false);
    onClose();
  };
  if (!memory) return null;

  const choose = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      setTooBig(true);
      return;
    }
    setTooBig(false);
    upload.mutate({ id: memory.id, photo: file }, { onSuccess: close });
  };
  const busy = upload.isPending || removePhoto.isPending;

  if (editing) return <MemoryEditSheet memory={memory} onClose={close} />;

  if (confirming) {
    return (
      <Sheet open onClose={close} title="Delete this memory?" labelledBy="del-mem-h">
        <Para>
          “{memory.title}” goes for both of you
          {memory.has_photo ? ", and the photo with it" : ""}. There is no undo.
        </Para>
        <div className="flex flex-col gap-1">
          <Button
            variant="secondary"
            className="border-red text-red"
            loading={remove.isPending}
            onClick={() => remove.mutate(memory.id, { onSuccess: close, onQueued: close })}
          >
            Delete it
          </Button>
          <Button variant="text" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={close} title={memory.title} labelledBy="mem-actions-h">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => choose(e.target.files?.[0] ?? null)}
      />
      {tooBig ? <Alert message="That photo is over 10MB. Pick a smaller one." /> : null}
      <div className="flex flex-col gap-1">
        <Button variant="secondary" icon="pencil" disabled={busy} onClick={() => setEditing(true)}>
          Edit the words or the day
        </Button>
        <Button
          variant="secondary"
          icon="image"
          loading={upload.isPending}
          onClick={() => fileInput.current?.click()}
        >
          {memory.has_photo ? "Change the photo" : "Add a photo"}
        </Button>
        {memory.has_photo ? (
          <Button
            variant="text"
            disabled={busy}
            loading={removePhoto.isPending}
            onClick={() => removePhoto.mutate(memory.id, { onSuccess: close, onQueued: close })}
          >
            Remove the photo
          </Button>
        ) : null}
        <Button
          variant="text"
          className="text-red"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          Delete this memory
        </Button>
      </div>
    </Sheet>
  );
}

function keptLine(count: number, oldest: string) {
  const memories = count === 1 ? "One memory" : `${count} memories`;
  return `${memories} kept, back to ${monthName(oldest)} ${oldest.slice(0, 4)}.`;
}

export default function Memories() {
  const memories = useMemories();
  // Hides the bottom add-button when the empty state already shows one.
  const hasAny = (memories.data?.length ?? 0) > 0;
  const [open, setOpen] = useState(false);
  const [acting, setActing] = useState<Memory | null>(null);
  // Persists (no auto-dismiss) since it flags a photo that still needs re-uploading.
  const [photoFailed, setPhotoFailed] = useState(false);
  const { bar } = useGoBack(routes.together);
  return (
    <>
      <TopBar {...bar} />
      <Main>
        <div className="pt-2">
          <Title size="display">Memories</Title>
        </div>
        {photoFailed ? (
          <div className="mt-3 flex flex-col gap-1.5">
            <Alert message="The memory was saved, but the photo didn’t upload." />
            <button
              type="button"
              onClick={() => setPhotoFailed(false)}
              className="press self-start px-1 text-[15px] font-semibold text-plum"
            >
              Got it
            </button>
          </div>
        ) : null}
        <QueryState queries={[memories]} loading={<Skeleton />}>
          {(memoriesData) => {
            if (memoriesData.length === 0) {
              return (
                <EmptyState
                  ghost="frames"
                  title="Your story starts here."
                  text="Save your first shared memory."
                  cta={
                    <Button icon="plus" onClick={() => setOpen(true)}>
                      Save a memory
                    </Button>
                  }
                />
              );
            }
            const sorted = [...memoriesData].sort((a, b) => b.date.localeCompare(a.date));
            return (
              <div className="mt-3.5 flex flex-col gap-[26px] pb-4">
                {sorted.map((m, idx) => {
                  const month = `${monthName(m.date)} ${m.date.slice(0, 4)}`;
                  const prev =
                    idx > 0
                      ? `${monthName(sorted[idx - 1].date)} ${sorted[idx - 1].date.slice(0, 4)}`
                      : null;
                  const showMonth = month !== prev;
                  return (
                    <div key={m.id} className="flex flex-col gap-3.5">
                      {showMonth ? <RunningHead>{month}</RunningHead> : null}
                      <article className="flex flex-col gap-1">
                        {m.has_photo ? <Photo label={m.title} src={m.photo_url} /> : null}
                        <div className="mt-2 flex items-start gap-2">
                          <div className="grow text-bodylg font-semibold tracking-[-0.01em]">
                            {m.title}
                          </div>
                          <button
                            type="button"
                            onClick={() => setActing(m)}
                            aria-label={`What to do with ${m.title}`}
                            className="press -mr-2.5 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-btn text-stone"
                          >
                            <Icon name="more" size={20} />
                          </button>
                        </div>
                        <div className="text-support text-stone">
                          {longDate(m.date)} {m.date.slice(0, 4)}
                          {m.location ? ` · ${m.location}` : ""}
                        </div>
                        {m.note ? (
                          <p
                            className="m-0 mt-0.5 text-[15px] leading-[1.55] text-stone"
                            data-selectable
                          >
                            {m.note}
                          </p>
                        ) : null}
                      </article>
                    </div>
                  );
                })}
                <Ornament caption={keptLine(sorted.length, sorted[sorted.length - 1].date)} />
              </div>
            );
          }}
        </QueryState>
      </Main>
      {hasAny ? (
        <BottomActions>
          <Button icon="plus" onClick={() => setOpen(true)}>
            Save a memory from today
          </Button>
        </BottomActions>
      ) : null}
      <MemoryComposer
        open={open}
        onClose={() => setOpen(false)}
        onPhotoFailed={() => setPhotoFailed(true)}
      />
      <MomentActions memory={acting} onClose={() => setActing(null)} />
    </>
  );
}

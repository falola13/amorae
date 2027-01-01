"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { useCouple } from "@/features/couple/hooks";
import { PartnerNotice } from "@/features/couple/components/partner-notice";
import {
  useAppreciations,
  useSendAppreciation,
  useUndoAppreciation,
} from "@/features/together/hooks";
import { appreciationSchema } from "@/lib/api/schemas";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { iso, relativeDay } from "@/lib/dates";
import { useOnline } from "@/lib/query/offline";
import { routes } from "@/lib/routes";
import { today } from "@/lib/today";
import {
  BareTextarea,
  Button,
  ComposeBar,
  Micro,
  Para,
  Sheet,
  Title,
  Toast,
} from "@/components/ui/kit";

type AppreciationFormInput = z.infer<typeof appreciationSchema>;

// The API accepts undo slightly longer than this, to cover slow connections (docs/API.md).
const UNDO_VISIBLE_MS = 5000;

export default function Appreciation() {
  const { goBack } = useGoBack(routes.together);
  const couple = useCouple();
  const list = useAppreciations();
  const send = useSendAppreciation();
  const undo = useUndoAppreciation();
  const online = useOnline();
  const [leaving, setLeaving] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const me = couple.data?.me;
  const partner = couple.data?.partner?.display_name ?? "your partner";
  const todayIso = iso(today());
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<AppreciationFormInput>({
    resolver: zodResolver(appreciationSchema),
    defaultValues: { text: "" },
  });
  useAskBeforeBack(isDirty, () => setLeaving(true));
  const onSubmit = (v: AppreciationFormInput) =>
    send.mutate(
      { text: v.text },
      {
        onSuccess: (a) => {
          setSentId(a.id);
          reset();
          setTimeout(() => setSentId(null), UNDO_VISIBLE_MS);
        },
        // No undo for a queued note: undo is online-only, and there's no id yet.
        onQueued: () => reset(),
      },
    );
  return (
    <>
      <ComposeBar
        heading={false}
        onCancel={() => (isDirty ? setLeaving(true) : goBack())}
        label={`To ${partner}`}
        done="Send"
        onDone={() => void handleSubmit(onSubmit)()}
        busy={send.isPending}
      />
      <main className="flex grow flex-col">
        <form
          method="post"
          onSubmit={handleSubmit(onSubmit)}
          className="flex flex-col gap-2.5 px-6 pt-6"
          noValidate
        >
          <Title>Something I appreciate about you&hellip;</Title>
          <BareTextarea
            id="ap"
            label="Something I appreciate about you"
            hideLabel
            rows={4}
            autoFocus
            placeholder="One true sentence is plenty."
            className="min-h-[110px] text-[19px] leading-[1.6]"
            error={errors.text?.message}
            {...register("text")}
          />
          <PartnerNotice />
          <button type="submit" className="sr-only">
            Send
          </button>
        </form>
      </main>
      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave without sending?"
        labelledBy="appreciation-leave-h"
      >
        <Para>What you have written here won&rsquo;t be kept.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={() => setLeaving(false)}>Keep writing</Button>
          <Button variant="text" onClick={goBack}>
            Leave
          </Button>
        </div>
      </Sheet>
      <section className="mt-7 flex grow flex-col px-6">
        <Micro className="pb-3">Between you, lately</Micro>
        <div className="flex flex-col gap-3">
          {(list.data ?? []).map((a) => (
            <div key={a.id} className="pebble flex flex-col gap-1 p-[22px]">
              <div className="text-support font-semibold text-stone">
                From {a.from_id === me?.id ? "you" : partner} &middot;{" "}
                {relativeDay(a.date, todayIso)}
              </div>
              <div className="text-body leading-[1.55]" data-selectable>
                {a.text}
              </div>
            </div>
          ))}
        </div>
        {list.data && list.data.length === 0 ? (
          <div className="py-3.5 text-support text-stone">Nothing yet. Say the first one.</div>
        ) : null}
      </section>
      {/* Undo is online-only (see features/together/writes.ts), so it's hidden while offline rather than offered and failed. */}
      {sentId ? (
        <Toast
          // Say why there's no Undo, rather than the button just not being there.
          message={online ? `Sent to ${partner}` : "Sent. Undo needs a connection."}
          action={online ? "Undo" : undefined}
          onAction={() => {
            undo.mutate(sentId);
            setSentId(null);
          }}
        />
      ) : null}
    </>
  );
}

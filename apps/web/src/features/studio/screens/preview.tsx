"use client";

import { useState } from "react";

import { NetworkBanner } from "@/components/layout/network-banner";
import { Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useMe } from "@/features/couple/hooks";
import { longDate, time12 } from "@/lib/dates";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { useAssets, useExperience } from "../hooks";
import { previewAt } from "../project";
import { Experience } from "../renderer/experience";
import { planOf } from "../schedule";
import type { Asset, StudioDocument } from "../schemas";
import { FullPage } from "./received";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Every moment worth looking at, in order. Times are pretend: nothing opens. */
function momentsOf(d: StudioDocument) {
  const plan = planOf(d);
  if (plan.discoveryAt === null || plan.finalAt === null) return [];
  const first = Date.parse(plan.releases[0].opens_at);
  return [
    { id: "before", label: "Before they know", at: plan.discoveryAt - MINUTE },
    ...(plan.discoveryAt < first
      ? [{ id: "countdown", label: "Counting down", at: plan.discoveryAt + MINUTE }]
      : []),
    ...plan.releases.map((p) => ({
      id: p.release_id,
      label:
        d.releases.find((r) => r.id === p.release_id)?.label ||
        `${longDate(p.local_date)}, ${time12(p.local_time)}`,
      at: Date.parse(p.opens_at),
    })),
    { id: "archived", label: "Long afterwards", at: plan.finalAt + 30 * DAY },
  ];
}

/** What my partner will see, at whichever moment I choose. Sends and counts nothing. */
export function PreviewScreen({ id, chapter }: { id: string; chapter?: string }) {
  const draft = useExperience(id);
  const assets = useAssets(id);
  const { bar, goBack } = useGoBack(routes.studioEdit(id));
  return (
    <QueryState
      queries={[draft, assets]}
      loading={
        <FullPage bar={bar}>
          <Skeleton lines={4} />
        </FullPage>
      }
      frame={(notice) => <FullPage bar={bar}>{notice}</FullPage>}
    >
      {(d, photos) => (
        <Preview
          id={id}
          document={d.document}
          assets={photos}
          chapter={chapter}
          onBack={goBack}
          key={d.revision}
        />
      )}
    </QueryState>
  );
}

function Preview({
  id,
  document,
  assets,
  chapter,
  onBack,
}: {
  id: string;
  document: StudioDocument;
  assets: Asset[];
  chapter?: string;
  onBack: () => void;
}) {
  const me = useMe().data?.display_name ?? "You";
  const moments = momentsOf(document);
  const [picked, setPicked] = useState(
    () => (moments.find((m) => m.id === chapter) ?? moments[1] ?? moments[0])?.id,
  );
  const moment = moments.find((m) => m.id === picked);
  const reader = moment ? previewAt(id, document, assets, moment.at) : null;

  const chooser = (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-ink px-6 py-2 font-sans text-support text-surface">
      <p className="font-semibold">Preview. Nothing is sent.</p>
      {moments.length > 0 && (
        <label className="flex min-h-11 min-w-0 items-center gap-2">
          <span className="shrink-0">Show me</span>
          <select
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
            className="h-10 min-w-0 rounded-full bg-surface px-3.5 font-semibold text-ink"
          >
            {moments.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  if (!reader || !moment)
    return (
      <div className="flex min-h-dvh flex-col bg-bg">
        <div style={{ height: "var(--safe-top)" }} className="bg-ink" />
        {chooser}
        <NetworkBanner />
        <main className="mx-auto flex w-full max-w-[520px] grow flex-col justify-center gap-4 px-6 py-16">
          <h1 className="m-0 font-text text-title font-[500]">
            {moment ? "They see nothing at all" : "There’s nothing to show yet"}
          </h1>
          <p className="text-body text-stone">
            {moment
              ? "No card, no notification and no hint that you are making anything. Choose another moment above."
              : "Add a chapter with a date, and you can look at it here."}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="press h-12 self-start font-semibold text-plum"
          >
            Back to editing
          </button>
        </main>
      </div>
    );
  return (
    <Experience
      key={moment.id}
      reader={reader}
      now={moment.at}
      from={me}
      start={chapter === moment.id ? chapter : undefined}
      onBack={onBack}
      banner={chooser}
    />
  );
}

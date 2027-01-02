"use client";

import { useRouter } from "next/navigation";

import { Icon } from "@/components/icons";
import { longDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { useExperiences } from "./hooks";
import { occasionLabel } from "./registry";

/** What they have started and not sent, the latest first. */
export function useDrafts(enabled = true) {
  return (useExperiences(enabled).data?.pages.flatMap((p) => p.items) ?? [])
    .filter((s) => s.state === "draft")
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
}

/** What they were in the middle of, so nobody starts a second without knowing. */
export function CarryOn({ onGo }: { onGo?: (href: string) => void }) {
  const router = useRouter();
  const drafts = useDrafts();
  const last = drafts[0];
  if (!last) return null;
  const go = onGo ?? ((href: string) => router.push(href));
  return (
    <div className="flex shrink-0 flex-col">
      <button
        type="button"
        onClick={() => go(routes.studioMake(last.id))}
        className="press flex w-full items-center gap-4 rounded-card bg-plum-tint px-5 py-4 text-left text-ink"
      >
        <Icon name="pencil" size={24} className="shrink-0 text-plum" />
        <span className="flex min-w-0 grow flex-col gap-0.5">
          <span className="text-support font-semibold text-plum">Carry on with</span>
          <span className="truncate text-[17px] font-bold">{last.title || "Untitled"}</span>
          <span className="text-support text-stone">
            {occasionLabel(last.occasion, last.occasion_label)}, {longDate(last.event_date)}. Not
            sent yet
          </span>
        </span>
        <Icon name="right" size={18} className="shrink-0" />
      </button>
      {drafts.length > 1 && (
        <button
          type="button"
          onClick={() => go(routes.studio)}
          className="press min-h-11 self-start px-1 text-support font-semibold text-plum"
        >
          See all {drafts.length} you’ve started
        </button>
      )}
    </div>
  );
}

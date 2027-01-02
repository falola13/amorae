"use client";

import Link from "next/link";

import { LinkButton, Para, Row, Section } from "@/components/ui/kit";
import { useCouple } from "@/features/couple/hooks";
import type { Event } from "@/lib/api/types";
import { routes } from "@/lib/routes";
import type { Entries } from "./api";
import { useEventEntries, useExperiences, useReceived, useStudioStatus } from "./hooks";
import { receivedLine, ReceivedRows, receivedTitle } from "./screens/received-list";

// The ways into Studio from the rest of the app. Each is there only when it
// leads somewhere, and none tells one of you what the other is making.

/** Whether something new can be made: Studio is on, and there is someone to make it for. */
export function useCanMake(): boolean {
  const studio = useStudioStatus().data;
  const partner = useCouple().data?.partner;
  return Boolean(studio?.editing && partner);
}

const waiting = (received: ReturnType<typeof useReceived>) =>
  (received.data?.pages.flatMap((p) => p.items) ?? [])
    .filter((r) => r.stage !== "archived")
    // Home shows two, so nothing unopened may sit behind what they've read.
    .sort((a, b) => Number(b.unopened > 0) - Number(a.unopened > 0));

/** Home: what my partner has made for me, once I may know of it. */
export function StudioHomeCard() {
  const items = waiting(useReceived());
  const partner = useCouple().data?.partner?.display_name.split(" ")[0];
  if (items.length === 0 || !partner) return null;
  return (
    <Section
      label={`From ${partner}`}
      className="mt-6"
      trailing={
        items.length > 2 ? (
          <Link
            href={routes.studioReceivedAll}
            className="press -my-3 flex h-11 shrink-0 items-center text-[15px] font-semibold text-plum no-underline"
          >
            See all
          </Link>
        ) : undefined
      }
    >
      <ReceivedRows items={items.slice(0, 2)} />
    </Section>
  );
}

/** Together's line for Studio. */
export function StudioRow({ partner }: { partner: string }) {
  const studio = useStudioStatus().data;
  const canMake = useCanMake();
  const received = useReceived();
  // With making paused, it stays for anyone who has something in it.
  const mine = useExperiences(studio?.editing === false);
  const any = [received, mine].some((q) => q.data?.pages.some((p) => p.items.length > 0));
  if (!canMake && !any) return null;
  const ready = waiting(received).some((r) => r.unopened > 0);
  return (
    <Row
      title="Studio"
      sub={
        ready
          ? `Something from ${partner}, ready to open`
          : canMake
            ? `Make something for ${partner}`
            : "What you’ve made for each other"
      }
      href={routes.studio}
    />
  );
}

const MINE: Record<string, string> = {
  draft: "Continue my draft",
  published: "See what I scheduled",
  archived: "See what I made",
  cancelled: "See what I stopped",
};

function entryRows({ mine, received }: Entries) {
  return [
    ...received.map((r) => ({
      id: r.id,
      title: r.unopened > 0 ? "Open your surprise" : "Your surprise",
      sub: `${receivedTitle(r)}. ${receivedLine(r)}`,
      href: routes.studioReceived(r.id),
    })),
    ...mine.map((m) => ({
      id: m.id,
      title: MINE[m.state] ?? "See what I made",
      sub: m.title || "Untitled",
      href: m.state === "draft" ? routes.studioMake(m.id) : routes.studioEdit(m.id),
    })),
  ];
}

/**
 * On a calendar event. The way to make something is the same for both of you
 * whatever either has done, and doesn't wait on the private part, which is
 * only ever one's own.
 */
export function EventStudio({ event, over }: { event: Event; over: boolean }) {
  const canMake = useCanMake() && !over && !event.didnt_happen;
  const entries = useEventEntries(event.id).data;
  const rows = entries ? entryRows(entries) : [];
  if (!canMake && rows.length === 0) return null;
  const stillGoing = event.didnt_happen && entries?.mine.some((m) => m.state === "published");
  return (
    <Section label="Studio" className="mt-[22px]">
      {rows.map(({ id, ...row }, i) => (
        <Row key={id} {...row} last={!canMake && !stillGoing && i === rows.length - 1} />
      ))}
      {canMake && (
        <Row
          title="Create in Studio"
          sub="Make something for this day. Only you can see it until it opens."
          href={routes.studioNew({ event: event.id })}
          last
        />
      )}
      {stillGoing && (
        <Para size="support" className="py-3">
          Your surprise is still scheduled. Marking this as didn&rsquo;t happen doesn&rsquo;t stop
          it; you can do that in Studio.
        </Para>
      )}
    </Section>
  );
}

/** From the birthday week, for something made from scratch. */
export function BirthdayStudioLink() {
  if (!useCanMake()) return null;
  return (
    <section className="mt-12 flex flex-col items-start gap-4 border-t border-line pt-8">
      <Para>Want it to look and open your own way? Studio has room for that.</Para>
      <LinkButton variant="secondary" href={routes.studioNew({ occasion: "birthday" })}>
        Create a custom experience in Studio
      </LinkButton>
    </section>
  );
}

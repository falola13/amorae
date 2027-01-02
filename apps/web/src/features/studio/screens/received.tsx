"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { NetworkBanner } from "@/components/layout/network-banner";
import { Main, Screen } from "@/components/layout/screen";
import { Skeleton, TopBar } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { readableMessage } from "@/lib/query/client";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { useOpenChapter, useReact, useReceivedOne } from "../hooks";
import { Experience, useServerClock } from "../renderer/experience";
import type { Reader } from "../schemas";

/** A page with no tab bar around it still needs a way back and its notices. */
export function FullPage({ bar, children }: { bar: object; children: ReactNode }) {
  return (
    <Screen>
      <div className="shrink-0" style={{ height: "calc(var(--safe-top) + 8px)" }} />
      <NetworkBanner />
      <TopBar {...bar} />
      <Main className="pt-4">{children}</Main>
    </Screen>
  );
}

/** What my partner made for me, as far as it has opened. */
export function ReceivedScreen({ id, inside }: { id: string; inside?: boolean }) {
  const found = useReceivedOne(id);
  const { bar, goBack } = useGoBack(routes.studioReceivedAll);
  return (
    <QueryState
      queries={[found]}
      loading={
        <FullPage bar={bar}>
          <Skeleton lines={4} />
        </FullPage>
      }
      frame={(notice) => <FullPage bar={bar}>{notice}</FullPage>}
    >
      {(reader) => (
        <Reading
          reader={reader}
          inside={inside}
          toldAt={found.dataUpdatedAt}
          refetch={() => void found.refetch()}
          goBack={goBack}
        />
      )}
    </QueryState>
  );
}

/** setTimeout can't count past this; a minute's polling covers the rest. */
const LONGEST_WAIT = 2 ** 31 - 1;

function Reading({
  reader,
  inside,
  toldAt,
  refetch,
  goBack,
}: {
  reader: Reader;
  /** They have already said "open it" somewhere else. */
  inside?: boolean;
  toldAt: number;
  refetch: () => void;
  goBack: () => void;
}) {
  const partner = useCouple().data?.partner?.display_name ?? "Your partner";
  const open = useOpenChapter();
  const react = useReact();
  const [start] = useState(() => (inside ? reader.chapters.at(-1) : undefined));
  const told = useRef(false);
  const ends = reader.countdown && Date.parse(reader.countdown.ends_at);
  const now = useServerClock(reader.server_now, toldAt, ends !== undefined);

  useEffect(() => {
    // Once: a write's function is new on every render, and its answer causes one.
    if (!start || start.opened || told.current) return;
    told.current = true;
    open.mutate({ id: reader.id, release: start.id });
  }, [start, open, reader.id]);

  // The moment the countdown ends there is something new to fetch.
  useEffect(() => {
    if (ends === undefined) return;
    const wait = ends - Date.parse(reader.server_now) - (Date.now() - toldAt) + 500;
    if (wait > LONGEST_WAIT) return;
    const t = setTimeout(refetch, Math.max(1000, wait));
    return () => clearTimeout(t);
  }, [ends, reader.server_now, toldAt, refetch]);

  return (
    <Experience
      reader={reader}
      now={now}
      from={partner}
      start={start?.id}
      onBack={goBack}
      banner={<NetworkBanner />}
      // Only so "not opened yet" can go away. Failing changes nothing they'd see.
      onOpen={(release) => open.mutate({ id: reader.id, release })}
      onReact={(release, reaction) =>
        react.mutate(
          { id: reader.id, release, reaction },
          { onError: (e) => notify(readableMessage(e)) },
        )
      }
    />
  );
}

"use client";

import { useState } from "react";

import { Main } from "@/components/layout/screen";
import {
  Button,
  EmptyState,
  LinkButton,
  Para,
  Row,
  Section,
  Title,
  TopBar,
} from "@/components/ui/kit";
import { inPage, QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { useExperiences, useReceived, useStudioStatus } from "../hooks";
import type { Summary } from "../schemas";
import { progressOf, summaryLine } from "./lines";
import { ReceivedRows } from "./received-list";

function Mine({ items, now }: { items: Summary[]; now: number }) {
  return items.map((s, i) => (
    <Row
      key={s.id}
      title={s.title || "Untitled"}
      sub={summaryLine(s, now)}
      href={s.state === "draft" ? routes.studioMake(s.id) : routes.studioEdit(s.id)}
      last={i === items.length - 1}
    />
  ));
}

export function StudioHome() {
  const status = useStudioStatus();
  const mine = useExperiences();
  const received = useReceived();
  const partner = useCouple().data?.partner?.display_name ?? "your partner";
  const { bar } = useGoBack(routes.together);
  const [now] = useState(() => Date.now());
  return (
    <>
      <TopBar {...bar} />
      <QueryState queries={[status, mine, received]} frame={inPage}>
        {(studio, own, sent) => {
          const items = own.pages.flatMap((p) => p.items);
          const making = items.filter((s) => progressOf(s, now) === "making");
          const scheduled = items.filter((s) => progressOf(s, now) === "scheduled");
          const finished = items.some((s) => progressOf(s, now) === "finished");
          const forMe = sent.pages.flatMap((p) => p.items).filter((r) => r.stage !== "archived");
          const any = sent.pages.some((p) => p.items.length > 0);
          const create = studio.editing && (
            <LinkButton href={routes.studioNew()} icon="plus">
              Make something
            </LinkButton>
          );
          return (
            <Main className="pb-16">
              <Title>Studio</Title>
              <Para size="support" className="mt-2">
                Make something for {partner}: letters, photos, a surprise that opens over days.
                Nobody sees it until the moment you choose.
              </Para>
              {!studio.editing && (
                <Para size="support" className="mt-4">
                  New ones and changes are paused just now. Anything scheduled still opens on time.
                </Para>
              )}
              {forMe.length > 0 && (
                <Section label="For you" className="mt-8">
                  <ReceivedRows items={forMe.slice(0, 3)} />
                </Section>
              )}
              {making.length + scheduled.length === 0 ? (
                studio.editing && (
                  <div className="pt-8">
                    <EmptyState
                      ghost="frames"
                      title={finished ? "Nothing on the go" : "Your first one"}
                      text="Start with a letter for one evening, or plan every day up to a birthday."
                      cta={create}
                    />
                  </div>
                )
              ) : (
                <>
                  {making.length > 0 && (
                    <Section label="Carry on with" className="mt-7">
                      <Mine items={making} now={now} />
                    </Section>
                  )}
                  <div className="mt-6">{create}</div>
                  {scheduled.length > 0 && (
                    <Section label="Scheduled" className="mt-8">
                      <Mine items={scheduled} now={now} />
                    </Section>
                  )}
                </>
              )}
              {studio.editing && (
                <Section label="To send to anyone" className="mt-8">
                  <Row
                    title="Make a flyer"
                    sub="A dinner or a party: the day, the place, and an image to share"
                    href={routes.studioFlyer}
                    last
                  />
                </Section>
              )}
              {mine.hasNextPage && (
                <Button
                  variant="text"
                  className="mt-4"
                  loading={mine.isFetchingNextPage}
                  onClick={() => void mine.fetchNextPage()}
                >
                  Show more
                </Button>
              )}
              <Section label="Kept" className="mt-8">
                {any && (
                  <Row
                    title="Made for you"
                    sub="Everything that has opened to you"
                    href={routes.studioReceivedAll}
                  />
                )}
                <Row
                  title="Finished"
                  sub="What you made, to look back on or use again"
                  href={routes.studioArchive}
                />
                <Row
                  title="My designs"
                  sub="Looks you saved to use again"
                  href={routes.studioDesigns}
                  last
                />
              </Section>
            </Main>
          );
        }}
      </QueryState>
    </>
  );
}

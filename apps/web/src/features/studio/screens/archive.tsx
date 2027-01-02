"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Main } from "@/components/layout/screen";
import {
  Button,
  EmptyState,
  LinkButton,
  Para,
  Row,
  Skeleton,
  Title,
  TopBar,
} from "@/components/ui/kit";
import { inPage, QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { DuplicateSheet } from "../editor/copies";
import { useExperiences, useStudioStatus } from "../hooks";
import type { Summary } from "../schemas";
import { progressOf, summaryLine } from "./lines";

/** What I made that is over: to look at again, or to start from. */
export function ArchiveScreen() {
  const mine = useExperiences();
  const status = useStudioStatus();
  const zone = useCouple().data?.timezone ?? "UTC";
  const { bar } = useGoBack(routes.studio);
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const [again, setAgain] = useState<Summary | null>(null);
  return (
    <>
      <TopBar {...bar} />
      <QueryState
        queries={[mine, status]}
        frame={inPage}
        loading={
          <Main>
            <Skeleton lines={4} />
          </Main>
        }
      >
        {(data, studio) => {
          const done = data.pages
            .flatMap((p) => p.items)
            .filter((s) => progressOf(s, now) === "finished");
          return (
            <Main className="pb-16">
              <Title>Finished</Title>
              <Para size="support" className="mt-2">
                What you made, as it was. Use one again and only the day changes.
              </Para>
              {done.length === 0 && !mine.hasNextPage ? (
                <div className="pt-8">
                  <EmptyState
                    ghost="frames"
                    title="Nothing finished yet"
                    text="Once everything in a surprise has opened, it’s kept here."
                    cta={
                      <LinkButton variant="secondary" href={routes.studio}>
                        Back to Studio
                      </LinkButton>
                    }
                  />
                </div>
              ) : (
                <div className="pebble mt-6 px-[18px] py-1">
                  {done.map((s) => (
                    <div key={s.id} className="flex flex-col border-b border-line last:border-b-0">
                      <Row
                        title={s.title || "Untitled"}
                        sub={summaryLine(s, now)}
                        href={routes.studioPreview(s.id)}
                        last
                      />
                      {studio.editing && (
                        <div className="flex gap-6 pb-2">
                          <button
                            type="button"
                            onClick={() => setAgain(s)}
                            className="press min-h-11 text-support font-semibold text-plum"
                          >
                            Use it again
                          </button>
                          <button
                            type="button"
                            onClick={() => router.push(routes.studioEdit(s.id, { review: true }))}
                            className="press min-h-11 text-support font-semibold text-plum"
                          >
                            What they said
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {mine.hasNextPage && (
                <Button
                  variant="text"
                  className="mt-4"
                  loading={mine.isFetchingNextPage}
                  onClick={() => void mine.fetchNextPage()}
                >
                  Look further back
                </Button>
              )}
            </Main>
          );
        }}
      </QueryState>
      {again && (
        <DuplicateSheet
          from={{
            id: again.id,
            title: again.title,
            date: again.event_date,
            timezone: zone,
          }}
          onClose={() => setAgain(null)}
          onDone={(d) => router.push(routes.studioMake(d.id))}
        />
      )}
    </>
  );
}

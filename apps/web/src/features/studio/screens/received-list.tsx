"use client";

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
import { longDateYear } from "@/lib/dates";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { useReceived } from "../hooks";
import type { ReceivedSummary } from "../schemas";

/** One line for a thing I was sent: never more than has opened to me. */
export function receivedLine(r: ReceivedSummary): string {
  if (r.unopened > 0) return r.unopened === 1 ? "Ready to open" : `${r.unopened} ready to open`;
  if (r.stage === "countdown" && r.countdown)
    return `Opens ${longDateYear(r.countdown.event_date)}`;
  return r.latest_at ? longDateYear(r.latest_at.slice(0, 10)) : "On its way";
}
export const receivedTitle = (r: ReceivedSummary) =>
  r.teaser_title || r.latest_label || "Something for you";

export function ReceivedRows({ items }: { items: ReceivedSummary[] }) {
  return items.map((r, i) => (
    <Row
      key={r.id}
      icon={r.unopened > 0 ? "gift" : "letter"}
      title={receivedTitle(r)}
      sub={receivedLine(r)}
      href={routes.studioReceived(r.id)}
      last={i === items.length - 1}
    />
  ));
}

/** Everything my partner has made for me that I can know about. */
export function ReceivedList() {
  const all = useReceived();
  const partner = useCouple().data?.partner?.display_name ?? "Your partner";
  const { bar } = useGoBack(routes.studio);
  return (
    <>
      <TopBar {...bar} />
      <QueryState queries={[all]} frame={inPage}>
        {(data) => {
          const items = data.pages.flatMap((p) => p.items);
          const fresh = items.filter((r) => r.stage !== "archived");
          const kept = items.filter((r) => r.stage === "archived");
          return (
            <Main className="pb-16">
              <Title>For you</Title>
              {items.length === 0 ? (
                <div className="pt-8">
                  <EmptyState
                    ghost="lines"
                    title="Nothing here yet"
                    text={`When ${partner} makes something for you, it opens here.`}
                    cta={
                      <LinkButton variant="secondary" href={routes.studio}>
                        Make something for {partner}
                      </LinkButton>
                    }
                  />
                </div>
              ) : (
                <Para size="support" className="mt-2">
                  What {partner} has made for you.
                </Para>
              )}
              {fresh.length > 0 && (
                <Section label="Now" className="mt-8">
                  <ReceivedRows items={fresh} />
                </Section>
              )}
              {kept.length > 0 && (
                <Section label="Kept" className="mt-8">
                  <ReceivedRows items={kept} />
                </Section>
              )}
              {all.hasNextPage && (
                <Button
                  variant="text"
                  className="mt-4"
                  loading={all.isFetchingNextPage}
                  onClick={() => void all.fetchNextPage()}
                >
                  Show more
                </Button>
              )}
            </Main>
          );
        }}
      </QueryState>
    </>
  );
}

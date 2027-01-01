"use client";

import Link from "next/link";

import { Main } from "@/components/layout/screen";
import { Micro, Para, Skeleton, Title, TopBar } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { Artwork } from "@/features/themes/artwork";
import { useThemes } from "@/features/themes/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

/** Every year's theme, newest first, each with all that was written under it. */
export default function SeasonArchivePage() {
  const themes = useThemes();
  const { bar } = useGoBack(routes.history);
  return (
    <>
      <TopBar {...bar} />
      <Main className="pb-12">
        <div className="pt-2">
          <Title size="display">Every season</Title>
        </div>
        <Para className="mt-1.5">
          Each year&rsquo;s theme, and everything you wrote under it. A new one joins on 1 January.
        </Para>
        <QueryState queries={[themes]} loading={<Skeleton lines={4} />}>
          {(items) => (
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {items.map((t) => (
                <Link
                  key={t.year}
                  href={routes.theme(t.year)}
                  className="press pebble flex flex-col overflow-hidden text-ink no-underline"
                >
                  <Artwork theme={t} />
                  <span className="flex flex-col px-[22px] pb-5 pt-4">
                    <Micro tone={t.active ? "plum" : "stone"}>
                      {t.active ? `${t.year}, this year` : t.year}
                    </Micro>
                    <span className="mt-1 font-text text-section">{t.title}</span>
                    <span className="mt-0.5 text-support text-stone">{t.scripture.reference}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </QueryState>
      </Main>
    </>
  );
}

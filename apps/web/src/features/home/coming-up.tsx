import Link from "next/link";

import { Icon, type IconName } from "@/components/icons";
import { Row, cx } from "@/components/ui/kit";
import { routes } from "@/lib/routes";
import type { ComingUpItem } from "./derive";

/** What an item leads with: how many days off it is, or how far along. */
function Figure({ item }: { item: ComingUpItem }) {
  const [figure, unit] =
    item.kind === "goal" ? [item.percent, "%"] : [item.days, item.days === 1 ? "day" : "days"];
  return (
    <span
      className={cx("lining flex items-baseline", item.kind === "goal" ? "gap-0.5" : "gap-1.5")}
    >
      <span className="font-text text-[44px] font-light leading-none tracking-[-0.03em]">
        {figure}
      </span>
      <span className="text-support text-stone">{unit}</span>
    </span>
  );
}

/** Cards that ask for something to look forward to, in the order they fill a short shelf. */
const IDEAS: { title: string; sub: string; icon: IconName; href: string }[] = [
  {
    title: "Plan something together",
    sub: "A dinner, a trip, a call",
    icon: "calendar",
    href: routes.eventNew(),
  },
  {
    title: "Count down to a day",
    sub: "A date that matters to you",
    icon: "clock",
    href: routes.milestones,
  },
  {
    title: "Start a goal",
    sub: "Something to work towards",
    icon: "target",
    href: routes.goalNew,
  },
];
/** Enough to slide through on a phone. */
const FULL = 3;

const CARD = "press pebble flex w-full flex-col gap-5 p-[18px] text-ink no-underline";

/** Side by side, as many to a row as leaves no card alone on the last one. */
const WIDE_COLUMNS: Record<number, string> = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  5: "md:grid-cols-3",
  6: "md:grid-cols-3",
};

/**
 * What the two of you have ahead, nearest first. On a phone it slides sideways
 * and the next card always shows at the edge, so it's plain there is more; it
 * never moves by itself. With room to spare they all stand side by side.
 */
export function ComingUp({
  items,
  eventsBroke,
  goalsBroke,
  alone,
}: {
  items: ComingUpItem[];
  eventsBroke: boolean;
  goalsBroke: boolean;
  /** Nobody to plan with yet, so an empty shelf stays away. */
  alone: boolean;
}) {
  const broke = eventsBroke || goalsBroke;
  // Not when something failed to load: it may be there after all.
  const ideas = alone || broke ? [] : IDEAS.slice(0, Math.max(0, FULL - items.length));
  const count = items.length + ideas.length;
  if (count === 0 && !broke) return null;
  return (
    <section aria-labelledby="coming-h" className="mt-8">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="coming-h"
          className="m-0 font-text text-[20px] font-[500] tracking-[-0.01em] text-ink"
        >
          Coming up
        </h2>
        <Link
          href={routes.calendar}
          className="press flex min-h-11 items-center pl-3 text-support font-semibold text-plum no-underline"
        >
          Calendar
        </Link>
      </div>
      {count > 0 ? (
        <ul
          className={cx(
            // The padding is room for the cards' shadows, which scrolling would cut.
            "-mx-6 m-0 -mb-3 flex list-none snap-x snap-proximity scroll-px-6 gap-3 overflow-x-auto overscroll-x-contain px-6 pb-7 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            "md:mx-0 md:mb-0 md:grid md:overflow-visible md:px-0 md:pb-0",
            WIDE_COLUMNS[count] ?? "md:grid-cols-4",
          )}
        >
          {items.map((item) => (
            <li key={item.key} className="flex min-w-0 shrink-0 grow basis-[40vw] snap-start">
              <Link href={item.href} className={CARD}>
                <Figure item={item} />
                <span className="flex flex-col gap-1">
                  <span className="line-clamp-3 break-words font-text text-bodylg leading-[1.25]">
                    {item.title}
                  </span>
                  <span className="lining line-clamp-2 text-support text-stone">{item.sub}</span>
                </span>
              </Link>
            </li>
          ))}
          {ideas.map((idea) => (
            <li key={idea.title} className="flex min-w-0 shrink-0 grow basis-[40vw] snap-start">
              <Link href={idea.href} className={CARD}>
                <span className="flex h-11 items-center text-plum">
                  <Icon name={idea.icon} size={30} />
                </span>
                <span className="flex flex-col gap-1">
                  <span className="break-words font-text text-bodylg leading-[1.25]">
                    {idea.title}
                  </span>
                  <span className="text-support text-stone">{idea.sub}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {broke ? (
        <div className="pebble mt-1 px-[18px] py-1 [&>:last-child]:border-b-0 md:mt-3">
          {eventsBroke ? (
            <Row
              icon="alert"
              title="Plans didn’t load"
              sub="Open events to try again"
              href={routes.events}
            />
          ) : null}
          {goalsBroke ? (
            <Row
              icon="alert"
              title="Goals didn’t load"
              sub="Open goals to try again"
              href={routes.goals}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

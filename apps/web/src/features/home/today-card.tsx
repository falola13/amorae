"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Icon } from "@/components/icons";
import { cx, LiquidHeart, Micro, StatusMark } from "@/components/ui/kit";
import { useTodayRequests } from "@/features/prayers/hooks";
import { useTodayQuestion } from "@/features/questions/hooks";
import { useActiveChallenges } from "@/features/together/hooks";
import { answersRead } from "./question-card";
import { todayHeadline, todayList, type TodayInput, type TodayItem } from "./today-list";

/** Rows shown before "Show all": a glance, not a page. */
const AT_A_GLANCE = 5;

/* How full the heart was when this card was last on screen. Coming back from
   doing something, it rises from there, so the last thing done is seen to count. */
let heart = { day: "", level: 0 };
const levelBefore = (day: string) => (heart.day === day ? heart.level : 0);
const rememberLevel = (day: string, level: number) => {
  heart = { day, level };
};

/** Brings a section of Home up to read, and unless its box is about to open, marks it with a touch of plum. */
function goTo(id: string, mark: boolean) {
  const el = document.getElementById(id);
  if (!el) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  if (calm || !mark) return;
  const plum = "color-mix(in srgb, var(--color-plum) 55%, transparent)";
  el.animate?.(
    [
      { outline: `2px solid transparent`, outlineOffset: "10px" },
      { outline: `2px solid ${plum}`, outlineOffset: "4px" },
      { outline: `2px solid transparent`, outlineOffset: "4px" },
    ],
    { duration: 1400, delay: 350, easing: "ease-out" },
  );
}

/**
 * What today holds for me: the few things to do and the plans to keep, said
 * once at the top of Home, each a tap from where it is done. The first is the
 * one worth doing now. Ticked things sink, and the heart fills as they do;
 * when everything is done the list folds away and only the heart is left.
 */
export function TodayCard({
  onWrite,
  ...about
}: Omit<TodayInput, "question" | "answersRead" | "theirRequest" | "challenges"> & {
  /** Opens the box for today's answer. */
  onWrite: () => void;
}) {
  const question = useTodayQuestion();
  const requests = useTodayRequests();
  const challenges = useActiveChallenges();
  const [all, setAll] = useState(false);

  // Said once and whole, rather than growing row by row as each answer arrives.
  const settled = !question.isLoading && !requests.isLoading && !challenges.isLoading;
  const items = settled
    ? todayList({
        ...about,
        question: question.data,
        answersRead: question.data ? answersRead(question.data.asked_on) : false,
        theirRequest: requests.data?.theirs,
        challenges: challenges.data,
      })
    : [];
  const done = items.filter((i) => i.done).length;
  const target = items.length ? done / items.length : 0;
  const day = about.todayIso;
  const [level, setLevel] = useState(() => levelBefore(day));
  useEffect(() => {
    if (!settled) return;
    rememberLevel(day, target);
    const t = setTimeout(() => setLevel(target), 250);
    return () => clearTimeout(t);
  }, [settled, day, target]);

  if (items.length === 0) return null;
  const finished = done === items.length;
  const shown = all ? items : finished ? [] : items.slice(0, AT_A_GLANCE);
  const hidden = items.length - shown.length;

  return (
    <section aria-labelledby="today-h" className="pebble mt-6 animate-rise px-[22px] pb-2 pt-5">
      <div className="flex items-center justify-between gap-4 pb-3">
        <div className="min-w-0">
          <Micro>For you, today</Micro>
          <h2
            id="today-h"
            className="m-0 mt-1.5 font-text text-[27px] font-normal leading-[1.12] tracking-[-0.015em] text-ink"
          >
            {todayHeadline(items, about.now.getHours())}
          </h2>
        </div>
        <span
          role="img"
          aria-label={`${done} of ${items.length} done`}
          className="shrink-0 text-edge"
        >
          <LiquidHeart full={level >= 1} level={level} size={52} />
        </span>
      </div>
      {shown.length > 0 ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {shown.map((item, i) => (
            <li
              key={item.key}
              className="animate-rise border-t border-line"
              style={{ animationDelay: `${60 + i * 55}ms` }}
            >
              <TodayRow item={item} lead={i === 0 && !item.done} onWrite={onWrite} />
            </li>
          ))}
        </ul>
      ) : null}
      {hidden > 0 || all ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          aria-expanded={all}
          className="press -mt-1 min-h-11 text-[15px] font-semibold text-plum"
        >
          {all ? "Show less" : finished ? "See what you did" : `${hidden} more`}
        </button>
      ) : null}
    </section>
  );
}

/** One thing: its tick, what it is, and the way to it. The first is set larger, with its arrow in plum. */
function TodayRow({
  item,
  lead,
  onWrite,
}: {
  item: TodayItem;
  lead: boolean;
  onWrite: () => void;
}) {
  const inner = (
    <>
      <StatusMark done={item.done} size={24} label={item.done ? "Done" : "To do"} />
      <span className="flex min-w-0 grow flex-col">
        <span
          className={cx(
            "[overflow-wrap:anywhere]",
            lead
              ? "font-text text-[20px] leading-[1.25] text-ink"
              : "text-[16px] font-semibold leading-[1.35]",
            item.done ? "text-stone" : "text-ink",
          )}
        >
          {item.title}
        </span>
        {item.sub ? (
          <span className="mt-0.5 line-clamp-2 text-support text-stone">{item.sub}</span>
        ) : null}
      </span>
      {lead ? (
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-plum text-surface"
        >
          <Icon name="right" size={18} strokeWidth={2} />
        </span>
      ) : item.done ? null : (
        <Icon name="right" size={18} className="shrink-0 text-stone" />
      )}
    </>
  );
  const cls = cx(
    "press flex w-full items-center gap-3.5 text-left no-underline",
    lead ? "min-h-[72px] py-3.5" : item.done ? "min-h-12 py-2" : "min-h-[60px] py-2.5",
  );
  const { goes } = item;
  if ("href" in goes) {
    return (
      <Link href={goes.href} className={cls}>
        {inner}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      onClick={() => {
        const opens = item.key === "question" && !item.done;
        goTo(goes.section, !opens);
        // Once it is in view, so the page doesn't jump to the box instead of gliding.
        if (opens) setTimeout(onWrite, 550);
      }}
    >
      {inner}
    </button>
  );
}

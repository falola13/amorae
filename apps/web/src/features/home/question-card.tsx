"use client";

import Link from "next/link";

import { Icon } from "@/components/icons";
import { useEffect, useRef, useState } from "react";

import { BareTextarea, Button, Decode, Para, Seal, Section, StatusMark } from "@/components/ui/kit";
import { useAnswerQuestion, useReadGuesses, useTodayQuestion } from "@/features/questions/hooks";
import { VerdictTag } from "@/features/questions/verdict";
import type { QuestionAnswer, QuestionEntry, QuestionPrevious } from "@/lib/api/types";
import { isAbsence } from "@/lib/api/envelope";
import { longDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { DidntLoad } from "./didnt-load";

const MAX = 1000;

/* Whether today's answers have been opened on this device: the reveal plays
   its decode once, and Home stops asking for attention after that. Device
   storage, not the server: it is about this screen, not about the couple. */
/* By day, not by question: the same question comes round again, sealed again. */
const openedKey = (day: string) => `amorae:opened:${day}`;
function hasOpened(day: string): boolean {
  try {
    return Boolean(window.localStorage.getItem(openedKey(day)));
  } catch {
    return true; // storage unavailable: never nag
  }
}
/** Marks the answers opened; true if this is the first time. */
function markOpened(day: string): boolean {
  if (typeof window === "undefined") return false;
  if (hasOpened(day)) return false;
  try {
    window.localStorage.setItem(openedKey(day), "1");
  } catch {
    /* storage unavailable: just play */
  }
  return true;
}

/**
 * Today's question, sealed until both of you have written. While you haven't,
 * it is a change of paper with an envelope flap, not a second raised card.
 * Once you have, it settles into a ruled block. The seal is the server's:
 * `theirs` simply is not in the response until you have answered.
 */
export function QuestionCard({ partner }: { partner: string }) {
  const today = useTodayQuestion();
  const first = partner.split(" ")[0];
  if (!today.data) {
    // Said, not hidden: a missing question looks like a day without one.
    if (!today.isError || isAbsence(today.error)) return null;
    return (
      <Section label="Today’s question" className="mt-8">
        <DidntLoad what="Today’s question" onRetry={() => void today.refetch()} />
      </Section>
    );
  }
  const {
    question,
    mine,
    theirs,
    theirs_answered: theyAnswered,
    previous,
    can_guess: canGuess,
  } = today.data;

  if (mine) {
    return (
      <section
        id="today-question"
        aria-label="Today’s question"
        className="pebble mt-8 scroll-mt-6 p-[22px]"
      >
        <div className="text-micro uppercase text-stone">Today’s question</div>
        <h2 className="m-0 mt-2 font-text text-section" data-selectable>
          {question}
        </h2>
        {theirs ? (
          <Both day={today.data.asked_on} mine={mine} theirs={theirs} first={first} />
        ) : (
          <Sealed
            question={question}
            mine={mine}
            first={first}
            previous={previous}
            canGuess={canGuess}
          />
        )}
        <PastLink />
      </section>
    );
  }

  return (
    <section
      id="today-question"
      aria-label="Today’s question"
      className="relative -mx-6 mt-8 scroll-mt-6 bg-paper px-6 pb-6 md:-mx-8 md:px-8"
    >
      <svg
        className="-mx-6 block h-10 w-[calc(100%+3rem)] md:-mx-8 md:w-[calc(100%+4rem)]"
        viewBox="0 0 390 40"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 0 L195 38 L390 0 Z"
          className="fill-bg stroke-edge"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <svg
        className="absolute left-1/2 top-[18px] -ml-[22px] h-11 w-11"
        viewBox="0 0 44 44"
        aria-hidden="true"
      >
        <path
          className="fill-plum"
          d="M22 2c4 0 6 2.5 9.5 3.6 3.6 1.2 7.2 2.6 8.4 6.4 1.1 3.4-.8 6.6-.2 10 .7 3.7 2.6 7-.1 10.3-2.6 3.1-6.4 3-9.8 4.6-3 1.5-5 4.8-8.5 4.9-3.6.1-5.9-3-9-4.6-3.3-1.6-7.1-1.9-9.2-5.1-2-3.2-.4-6.6-.7-10.1-.3-3.5-2.5-6.8-1-10.1 1.6-3.5 5.4-4.2 8.7-5.6C13.5 4.6 18 2 22 2z"
        />
        <text
          x="22"
          y="29"
          textAnchor="middle"
          className="fill-surface font-text text-[22px] font-medium italic"
        >
          &amp;
        </text>
      </svg>

      <div className="mt-5 text-micro uppercase text-stone">Today’s question</div>
      <h2 className="m-0 mt-3 font-text text-section" data-selectable>
        {question}
      </h2>

      <Unanswered first={first} theyAnswered={theyAnswered} canGuess={canGuess} />

      <PastLink />
    </section>
  );
}

function PastLink() {
  return (
    <Link
      href={routes.questions}
      className="press mt-1 inline-flex h-11 items-center text-[15px] font-semibold text-plum no-underline"
    >
      Past questions
    </Link>
  );
}

function Who({
  first,
  theyAnswered,
  iAnswered,
}: {
  first: string;
  theyAnswered: boolean;
  iAnswered: boolean;
}) {
  return (
    <div className="mb-1 mt-4 flex flex-wrap gap-x-5 gap-y-1 text-support">
      <span className="inline-flex items-center gap-2">
        <StatusMark done={theyAnswered} size={20} label={theyAnswered ? "Answered" : "Not yet"} />
        {first} {theyAnswered ? "answered" : "hasn’t yet"}
      </span>
      <span className="inline-flex items-center gap-2">
        <StatusMark done={iAnswered} size={20} label={iAnswered ? "Answered" : "Not yet"} />
        You{iAnswered ? " answered" : ", not yet"}
      </span>
    </div>
  );
}

function Unanswered({
  first,
  theyAnswered,
  canGuess,
}: {
  first: string;
  theyAnswered: boolean;
  canGuess: boolean;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <>
      <Who first={first} theyAnswered={theyAnswered} iAnswered={false} />
      <Para size="support" className="mb-4">
        {theyAnswered
          ? "Both answers stay sealed until yours is written."
          : "Neither answer opens until you have both written yours."}
      </Para>
      {writing ? (
        <Composer
          initial=""
          guessAt={canGuess ? first : undefined}
          initialGuess=""
          onDone={() => setWriting(false)}
          onCancel={() => setWriting(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setWriting(true)}>
          Write your answer
        </Button>
      )}
    </>
  );
}

function Mine({
  question,
  mine,
  first,
  canGuess,
}: {
  question: string;
  mine: QuestionAnswer;
  first: string;
  /** While their answer is still sealed, the guess can still be changed. */
  canGuess?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="mt-4 flex flex-col gap-1 border-t border-line pt-4">
      <span className="text-micro uppercase text-stone">You</span>
      {editing ? (
        <Composer
          question={question}
          initial={mine.text}
          guessAt={canGuess ? first : undefined}
          initialGuess={mine.guess}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <p className="m-0 font-text text-bodylg text-ink" data-selectable>
            {mine.text}
          </p>
          <div className="-ml-2">
            <Button variant="quiet" onClick={() => setEditing(true)}>
              Change
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** The last time this same question came round and you both answered it. */
function LastTime({ previous, first }: { previous?: QuestionPrevious; first: string }) {
  if (!previous?.mine || !previous.theirs) return null;
  return (
    <div className="mt-4 flex flex-col gap-1 border-t border-line pt-4">
      <span className="text-micro uppercase text-stone">
        Last time ({longDate(previous.asked_on)})
      </span>
      <p className="m-0 text-support text-stone" data-selectable>
        You said <span className="font-text text-ink">{previous.mine.text}</span>
      </p>
      <p className="m-0 text-support text-stone" data-selectable>
        {first} said <span className="font-text text-ink">{previous.theirs.text}</span>
      </p>
    </div>
  );
}

/** You have answered and they have not: yours, and a note that theirs is sealed. */
function Sealed({
  question,
  mine,
  first,
  previous,
  canGuess,
}: {
  question: string;
  mine: QuestionAnswer;
  first: string;
  previous?: QuestionPrevious;
  canGuess: boolean;
}) {
  return (
    <>
      <div className="mt-2 flex items-center gap-3">
        <Seal broken={false} size={44} />
        <Para size="support" className="m-0">
          Sealed until {first} answers
        </Para>
      </div>
      {mine.guess ? (
        <Para size="support" className="mt-1 text-stone">
          Your guess is in too. It opens with the answers.
        </Para>
      ) : null}
      <Mine question={question} mine={mine} first={first} canGuess={canGuess} />
      <LastTime previous={previous} first={first} />
    </>
  );
}

/** You both answered: one row on Home, opening the reveal on its own screen. */
function Both({
  day,
  mine,
  theirs,
  first,
}: {
  day: string;
  mine: QuestionAnswer;
  theirs: QuestionAnswer;
  first: string;
}) {
  const opened = hasOpened(day);
  const guessed = Boolean(mine.guess || theirs.guess);
  return (
    <Link
      href={routes.questionToday}
      className="press -mx-1 mt-4 flex items-center gap-3.5 rounded-[18px] bg-paper px-4 py-3.5"
    >
      {/* Whole until it is opened (the cracking happens on the reveal), then a tick. */}
      {opened ? <StatusMark done size={28} label="Read" /> : <Seal broken={false} size={36} />}
      <span className="flex min-w-0 grow flex-col">
        <span className="font-semibold text-ink">
          {opened ? "Your answers" : "Your answers are open"}
        </span>
        <span className="text-support text-stone">
          {opened
            ? `Read them again${guessed ? ", with your guesses" : ""}`
            : `See what ${first} wrote${guessed ? ", and how close your guesses came" : ""}`}
        </span>
      </span>
      <Icon name="right" size={20} className="shrink-0 text-stone" />
    </Link>
  );
}

/**
 * Today's answers, opened: their answer breaks its seal and decodes the first
 * time it is read on this device, then yours, then the guesses and how close
 * each came, then the last time this question came round.
 */
export function TodayReveal({ today, first }: { today: QuestionEntry; first: string }) {
  const { question, mine, theirs, previous, can_judge: canJudge } = today;
  const [fresh] = useState(() => markOpened(today.asked_on));
  // Seen whole for a beat after the page settles, then broken.
  const [cracking, setCracking] = useState(false);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setCracking(true), 900);
    return () => clearTimeout(t);
  }, [fresh]);
  if (!mine || !theirs) return null;
  return (
    <>
      <div className="pt-2 text-micro uppercase text-stone">Today’s question</div>
      <h1 className="m-0 mt-2 font-text text-title" data-selectable>
        {question}
      </h1>
      <section className="pebble relative mt-9 p-[22px]">
        {/* The first time, the card arrives sealed like a letter and the seal
            breaks; it sits on the edge, so nothing moves when it goes. */}
        {fresh ? (
          <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2">
            <Seal broken={cracking} size={48} />
          </span>
        ) : null}
        <div className="flex flex-col gap-1">
          <span className="text-micro uppercase text-stone">{first}</span>
          <p className="m-0 font-text text-bodylg text-ink" data-selectable>
            <Decode text={theirs.text} play={fresh} />
          </p>
        </div>
        <Mine question={question} mine={mine} first={first} />
        <Game mine={mine} theirs={theirs} first={first} canJudge={canJudge} />
        <LastTime previous={previous} first={first} />
      </section>
    </>
  );
}

/**
 * The notice for today's question when it is waiting on you (HomeNotice decides whether it
 * is the one shown):
 * their answer is in and yours is not, or both are in and you haven't read
 * them yet. Null otherwise; Home is not a list of chores.
 */
export function useQuestionNotice(partner: string): Notice | null {
  const today = useTodayQuestion();
  const d = today.data;
  if (!d) return null;
  const first = partner.split(" ")[0];
  if (d.mine && d.theirs) {
    if (hasOpened(d.asked_on)) return null;
    return {
      href: routes.questionToday,
      head: "Your answers are open",
      line: `Read what ${first} wrote.`,
    };
  }
  if (!d.mine && d.theirs_answered) {
    return {
      href: "#today-question",
      head: `${first} has answered today’s question`,
      line: "Write yours to open theirs.",
    };
  }
  return null;
}

/** One slim plum row at the top of Home: what needs you, and where it goes. */
export interface Notice {
  href: string;
  head: string;
  line: string;
}

export function NoticeRow({ href, head, line }: Notice) {
  return (
    <Link
      href={href}
      className="press mt-5 flex animate-rise items-center gap-3 rounded-[20px] bg-plum-tint px-4 py-3"
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-plum" />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-support font-semibold text-ink">{head}</span>
        <span className="text-support text-stone">{line}</span>
      </span>
      <Icon name="right" size={18} className="shrink-0 text-plum" />
    </Link>
  );
}

/* ---------- Guess my answer ---------- */

function Guessed({ who, answer }: { who: string; answer: QuestionAnswer }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-micro uppercase text-stone">{who}</span>
      <p className="m-0 font-text text-bodylg italic leading-[1.45] text-ink" data-selectable>
        {`“${answer.guess}”`}
      </p>
      <VerdictTag answer={answer} className="mt-1.5" />
    </div>
  );
}

/**
 * What each of you thought the other would say, shown only once the answers
 * are open. A guess is written in the same breath as an answer and never
 * after, so by the time it is read here neither of you could have seen the
 * thing you were guessing at.
 */
function Game({
  mine,
  theirs,
  first,
  canJudge,
}: {
  mine: QuestionAnswer;
  theirs: QuestionAnswer;
  first: string;
  canJudge: boolean;
}) {
  const { mutate: readGuesses, isPending, isError } = useReadGuesses();
  // Opening this screen is the asking: someone is here to read the verdict,
  // so the guesses go to be read once, without a button to press for it.
  const asked = useRef(false);
  useEffect(() => {
    if (!canJudge || asked.current) return;
    asked.current = true;
    readGuesses();
  }, [canJudge, readGuesses]);
  if (!mine.guess && !theirs.guess) return null;
  return (
    <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4">
      <span className="text-micro uppercase text-stone">Guess my answer</span>
      {mine.guess ? (
        <Guessed who={`You thought ${first} would say`} answer={mine} />
      ) : (
        <Para size="support" className="m-0 text-stone">
          You didn’t guess this time. The box sits under your answer.
        </Para>
      )}
      {theirs.guess ? <Guessed who={`${first} thought you’d say`} answer={theirs} /> : null}
      {canJudge && isError ? (
        <div className="flex items-center justify-between gap-3">
          <Para size="support" className="m-0 text-stone">
            Couldn’t read your guesses just now.
          </Para>
          <Button variant="text" className="-mr-2 w-auto px-2" onClick={() => readGuesses()}>
            Try again
          </Button>
        </div>
      ) : canJudge || isPending ? (
        <Para size="support" className="m-0 animate-pulse text-stone">
          Reading how close you came…
        </Para>
      ) : null}
    </div>
  );
}

function Composer({
  initial,
  onDone,
  onCancel,
  question,
  guessAt,
  initialGuess,
}: {
  initial: string;
  onDone: () => void;
  onCancel: () => void;
  question?: string;
  /** Their first name while a guess may still be written; undefined once the
   *  two answers have opened and there is nothing left to guess at. */
  guessAt?: string;
  initialGuess?: string;
}) {
  const answer = useAnswerQuestion();
  const [text, setText] = useState(initial);
  const [guess, setGuess] = useState(initialGuess ?? "");
  const [error, setError] = useState<string | undefined>();

  const send = () => {
    if (!text.trim()) {
      setError("Write a little before you send it.");
      return;
    }
    setError(undefined);
    // Left out entirely when there is nothing to guess at any more, so
    // rewriting an answer after the reveal cannot disturb the guess.
    answer.mutate(
      { text, guess: guessAt === undefined ? undefined : guess },
      { onSuccess: onDone, onQueued: onDone },
    );
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div
        data-field-box
        className="rounded-input border border-edge bg-surface p-3 focus-within:border-[1.5px] focus-within:border-plum focus-within:ring-4 focus-within:ring-plum/15"
      >
        <BareTextarea
          label={question ? `Your answer to: ${question}` : "Your answer"}
          hideLabel
          autoFocus
          value={text}
          maxLength={MAX}
          rows={4}
          placeholder="Take your time."
          onChange={(e) => setText(e.target.value)}
          error={error}
          className="min-h-28 text-bodylg"
        />
      </div>
      {guessAt ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="question-guess" className="text-micro uppercase text-stone">
            And what will {guessAt} say?
          </label>
          <div
            data-field-box
            className="rounded-input border border-dashed border-edge bg-paper p-3 focus-within:border-solid focus-within:border-[1.5px] focus-within:border-plum focus-within:ring-4 focus-within:ring-plum/15"
          >
            <BareTextarea
              id="question-guess"
              label={`Your guess at what ${guessAt} will say`}
              hideLabel
              value={guess}
              maxLength={MAX}
              rows={2}
              placeholder="Optional. It stays sealed with the answers."
              onChange={(e) => setGuess(e.target.value)}
              className="min-h-16"
            />
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <Button type="submit" loading={answer.isPending}>
          Send
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

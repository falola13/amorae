"use client";

import Link from "next/link";
import { useState } from "react";

import { BareTextarea, Button, Decode, Para, Seal, StatusMark } from "@/components/ui/kit";
import { useAnswerQuestion, useReadGuesses, useTodayQuestion } from "@/features/questions/hooks";
import { VerdictTag } from "@/features/questions/verdict";
import type { QuestionAnswer, QuestionPrevious } from "@/lib/api/types";
import { longDate } from "@/lib/dates";
import { routes } from "@/lib/routes";

const MAX = 1000;

/**
 * Today's question, sealed until both of you have written. While you haven't,
 * it is a change of paper with an envelope flap, not a second raised card.
 * Once you have, it settles into a ruled block. The seal is the server's:
 * `theirs` simply is not in the response until you have answered.
 */
export function QuestionCard({ partner }: { partner: string }) {
  const today = useTodayQuestion();
  const first = partner.split(" ")[0];
  if (!today.data) return null;
  const {
    question,
    mine,
    theirs,
    theirs_answered: theyAnswered,
    previous,
    can_guess: canGuess,
    can_judge: canJudge,
  } = today.data;

  if (mine) {
    return (
      <section aria-label="Today’s question" className="pebble mt-8 p-[22px]">
        <div className="text-micro uppercase text-stone">Today’s question</div>
        <h2 className="m-0 mt-2 font-text text-section" data-selectable>
          {question}
        </h2>
        {theirs ? (
          <Both
            question={question}
            mine={mine}
            theirs={theirs}
            first={first}
            previous={previous}
            canJudge={canJudge}
          />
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
      aria-label="Today’s question"
      className="relative -mx-6 mt-8 bg-paper px-6 pb-6 md:-mx-8 md:px-8"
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

/** You both answered: one line, with the answers a tap away. */
function Both({
  question,
  mine,
  theirs,
  first,
  previous,
  canJudge,
}: {
  question: string;
  mine: QuestionAnswer;
  theirs: QuestionAnswer;
  first: string;
  previous?: QuestionPrevious;
  canJudge: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Decode only the first time these answers open on this device.
  const [fresh] = useState(() => {
    if (typeof window === "undefined") return false;
    const key = `amorae:opened:${question}`;
    try {
      if (window.localStorage.getItem(key)) return false;
      window.localStorage.setItem(key, "1");
    } catch {
      /* storage unavailable: just play */
    }
    return true;
  });
  return (
    <>
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-support text-stone">
          <StatusMark done size={20} label="Answered" />
          You both answered
        </span>
        <Button
          variant="text"
          className="-mr-2 w-auto px-2"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Hide answers" : "Show answers"}
        </Button>
      </div>
      {open ? (
        <>
          <div className="mt-4 flex flex-col gap-1">
            <span className="text-micro uppercase text-stone">{first}</span>
            <p
              className="m-0 flex items-start gap-3 font-text text-bodylg text-ink"
              data-selectable
            >
              <span className="mt-0.5 shrink-0">
                <Seal broken size={32} />
              </span>
              <Decode text={theirs.text} play={fresh} />
            </p>
          </div>
          <Mine question={question} mine={mine} first={first} />
          <Game mine={mine} theirs={theirs} first={first} canJudge={canJudge} />
          <LastTime previous={previous} first={first} />
        </>
      ) : null}
    </>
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
  const read = useReadGuesses();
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
      {canJudge ? (
        <div>
          <Button variant="secondary" loading={read.isPending} onClick={() => read.mutate()}>
            See how close you were
          </Button>
        </div>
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
      <div className="rounded-input border border-edge bg-surface p-3 focus-within:border-[1.5px] focus-within:border-plum">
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
          <div className="rounded-input border border-dashed border-edge bg-paper p-3 focus-within:border-solid focus-within:border-[1.5px] focus-within:border-plum">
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

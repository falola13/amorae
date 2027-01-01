"use client";

import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { useState, type FormEvent } from "react";

import {
  BareTextarea,
  Button,
  ComposeBar,
  Field,
  Para,
  Segmented,
  Sheet,
} from "@/components/ui/kit";
import {
  CUSTOM_DAY_PICKS,
  DEFAULT_CUSTOM_DAYS,
  MAX_CUSTOM_DAYS,
  MAX_CUSTOM_LINE,
  MIN_CUSTOM_DAYS,
  customProblem,
  customPrompts,
  linesToPrompts,
  startConfirm,
  startProblem,
  startedOnToSend,
  type CustomMode,
} from "@/features/together/challenges";
import {
  KindChips,
  StartsChips,
  tomorrow,
  type StartWhen,
} from "@/features/together/components/start-options";
import { useStartCustomChallenge } from "@/features/together/hooks";
import { isApiError } from "@/lib/api/errors";
import type { ChallengeKind } from "@/lib/api/types";
import { today } from "@/lib/today";
import { routes } from "@/lib/routes";

const MODES: { value: CustomMode; label: string }[] = [
  { value: "same", label: "Same every day" },
  { value: "each", label: "Different each day" },
];

/**
 * A challenge of the couple's own. Most are a habit — one line, many days —
 * so that is the default; writing thirty identical fields was the old way.
 * "Different each day" is one box, a line per day, so a list can be pasted.
 */
export default function NewChallengePage() {
  const start = useStartCustomChallenge();
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<CustomMode>("same");
  const [line, setLine] = useState("");
  // What is typed in the days box, which can be empty or half-typed.
  const [daysText, setDaysText] = useState(String(DEFAULT_CUSTOM_DAYS));
  const [list, setList] = useState("");
  const [kind, setKind] = useState<ChallengeKind>("together");
  const [when, setWhen] = useState<StartWhen>("today");
  const [date, setDate] = useState(tomorrow);
  const [leaving, setLeaving] = useState(false);
  const [errors, setErrors] = useState<{
    title?: string;
    prompts?: string;
    date?: string;
    form?: string;
  }>({});

  const days = Number(daysText);
  const listed = linesToPrompts(list).length;
  const dirty = title.trim() !== "" || line.trim() !== "" || list.trim() !== "";
  const { goBack: leave } = useGoBack(routes.challenges);
  useAskBeforeBack(dirty, () => setLeaving(true));
  const cancel = () => (dirty ? setLeaving(true) : leave());

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const prompts = customPrompts(mode, line, days, list);
    const problem = customProblem(title, prompts);
    if (problem) {
      setErrors(problem.startsWith("Give") ? { title: problem } : { prompts: problem });
      return;
    }
    const now = today();
    const dateProblem = when === "pick" ? startProblem(date, now) : null;
    if (dateProblem) {
      setErrors({ date: dateProblem });
      return;
    }
    setErrors({});
    const startedOn = when === "pick" ? startedOnToSend(date, now) : undefined;
    start.mutate(
      {
        custom: { title: title.trim(), prompts },
        ...(kind === "mine" ? { kind } : {}),
        ...(startedOn ? { started_on: startedOn } : {}),
      },
      {
        onSuccess: leave,
        onError: (err) => {
          if (isApiError(err)) {
            const f = err.fields ?? {};
            setErrors({
              title: f["custom.title"],
              prompts: f["custom.prompts"],
              date: f["started_on"],
              form: Object.keys(f).length ? undefined : err.message,
            });
          } else {
            setErrors({ form: "That didn’t go through. Try again in a moment." });
          }
        },
      },
    );
  };

  return (
    <>
      <ComposeBar
        onCancel={cancel}
        label="Our own challenge"
        done="Start"
        onDone={() => submit()}
        busy={start.isPending}
      />
      <main className="flex grow flex-col">
        <form onSubmit={submit} className="flex grow flex-col gap-5 px-6 pb-8 pt-5" noValidate>
          <Field
            label="Name"
            value={title}
            maxLength={80}
            autoFocus
            placeholder="Thirty days, no soda"
            error={errors.title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <Segmented
            label="How the days go"
            wrap
            options={MODES}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setErrors({});
            }}
          />

          {mode === "same" ? (
            <>
              <Field
                label="What to do each day"
                value={line}
                maxLength={MAX_CUSTOM_LINE}
                placeholder="No soda, fruit only"
                onChange={(e) => setLine(e.target.value)}
              />
              <div className="flex flex-col gap-2">
                <Segmented
                  label="Number of days"
                  options={CUSTOM_DAY_PICKS.map((n) => ({ value: n, label: n }))}
                  value={days}
                  onChange={(n) => setDaysText(String(n))}
                />
                <Field
                  label="Number of days"
                  hint={`Or any number from ${MIN_CUSTOM_DAYS} to ${MAX_CUSTOM_DAYS}.`}
                  inputMode="numeric"
                  value={daysText}
                  onChange={(e) => setDaysText(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  className="w-28"
                />
              </div>
              {line.trim() && days >= MIN_CUSTOM_DAYS && days <= MAX_CUSTOM_DAYS ? (
                <Para size="support" className="text-stone">
                  {days} days of: {line.trim()}
                </Para>
              ) : null}
            </>
          ) : (
            <div className="flex flex-col gap-1.5">
              <BareTextarea
                label="One line per day"
                rows={8}
                value={list}
                placeholder={
                  "Pray for each other’s week\nCook something new together\nWrite one thing you’re grateful for"
                }
                data-field
                className="min-h-[180px] rounded-input border border-edge bg-surface px-4 py-3 text-body leading-[1.6] focus:border-plum focus:ring-4 focus:ring-plum/15"
                onChange={(e) => setList(e.target.value)}
              />
              <Para size="support" className="text-stone">
                {listed === 0
                  ? `Write or paste a line for each day: ${MIN_CUSTOM_DAYS} to ${MAX_CUSTOM_DAYS}.`
                  : `${listed} ${listed === 1 ? "day" : "days"}`}
              </Para>
            </div>
          )}

          <KindChips value={kind} onChange={setKind} />
          <StartsChips
            when={when}
            onWhen={setWhen}
            date={date}
            onDate={setDate}
            error={errors.date}
          />
          <Para size="support" className="text-stone">
            {startConfirm(kind, when === "pick" ? startedOnToSend(date, today()) : undefined)}
          </Para>

          {errors.prompts ? (
            <div role="alert" className="text-support text-red">
              {errors.prompts}
            </div>
          ) : null}
          {errors.form ? (
            <div role="alert" className="text-support text-red">
              {errors.form}
            </div>
          ) : null}
          <button type="submit" className="sr-only">
            Start
          </button>
        </form>
      </main>

      <Sheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave without starting?"
        labelledBy="ch-leave-h"
      >
        <Para>What you have written here won&rsquo;t be kept.</Para>
        <div className="flex flex-col gap-1">
          <Button onClick={() => setLeaving(false)}>Keep writing</Button>
          <Button variant="text" onClick={leave}>
            Leave
          </Button>
        </div>
      </Sheet>
    </>
  );
}

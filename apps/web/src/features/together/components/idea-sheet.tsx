"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Alert, BareTextarea, Button, Field, Micro, Para, Sheet } from "@/components/ui/kit";
import { Stepper } from "@/components/ui/stepper";
import { readableMessage } from "@/lib/query/client";
import { notify } from "@/lib/store/toast";
import type { ChallengeKind, ChallengeSuggestion } from "@/lib/api/types";
import { keys } from "@/lib/query/keys";
import { today } from "@/lib/today";
import { startProblem, startedOnToSend } from "../challenges";
import {
  MAX_IDEA_DAYS,
  MIN_IDEA_DAYS,
  acceptOverrides,
  categoryName,
  ideaMeta,
  promptPreview,
  tweaksLeftLabel,
} from "../ideas";
import { useAcceptIdea, useDismissIdea, useTweakIdea } from "../hooks";
import { KindChips, StartsChips, tomorrow, type StartWhen } from "./start-options";

/** How long an "Ask for a change" request may be. The API refuses more. */
const MAX_REQUEST = 200;

/**
 * An idea the app made up for the two of you, as a sheet: read it, try it, adjust it, or
 * turn it down. Mounted only while open (the Sheet itself does that), so each opening
 * starts on the idea itself rather than wherever the last one was left.
 */
export function IdeaSheet({
  idea,
  open,
  onClose,
  partner,
}: {
  idea: ChallengeSuggestion | null;
  open: boolean;
  onClose: () => void;
  /** Their first name, for "Sent to Ben". */
  partner: string;
}) {
  if (!open || !idea) return null;
  return <Body idea={idea} onClose={onClose} partner={partner} />;
}

function Body({
  idea,
  onClose,
  partner,
}: {
  idea: ChallengeSuggestion;
  onClose: () => void;
  partner: string;
}) {
  const [adjusting, setAdjusting] = useState(false);
  return adjusting ? (
    <Adjust idea={idea} onClose={onClose} onBack={() => setAdjusting(false)} partner={partner} />
  ) : (
    <Look idea={idea} onClose={onClose} onAdjust={() => setAdjusting(true)} partner={partner} />
  );
}

/** What accepting did, in the words of a toast. */
const doneLine = (kind: ChallengeKind, partner: string): string =>
  kind === "together" ? `Sent to ${partner}` : "Started, just for you";

function Look({
  idea,
  onClose,
  onAdjust,
  partner,
}: {
  idea: ChallengeSuggestion;
  onClose: () => void;
  onAdjust: () => void;
  partner: string;
}) {
  const accept = useAcceptIdea();
  const dismiss = useDismissIdea();
  const [error, setError] = useState<string | null>(null);
  const preview = promptPreview(idea.prompts);

  const yes = () => {
    setError(null);
    accept.mutate(
      { id: idea.id, input: {} },
      {
        onSuccess: () => {
          notify(doneLine(idea.kind, partner));
          onClose();
        },
        onError: (e) => setError(readableMessage(e)),
      },
    );
  };
  const no = () =>
    dismiss.mutate(idea.id, {
      onSuccess: onClose,
      onQueued: onClose,
    });

  return (
    <Sheet open onClose={onClose} title="An idea for you two" labelledBy="idea-h">
      <div className="flex flex-col gap-1.5">
        <Micro tone="plum">{categoryName(idea.category)}</Micro>
        <p className="m-0 font-text text-section text-ink">{idea.title}</p>
        <Para>{idea.why}</Para>
        <p className="m-0 text-support font-semibold text-stone">{ideaMeta(idea)}</p>
      </div>
      <ul
        aria-label="A look at the days"
        className="m-0 flex list-none flex-col gap-1.5 rounded-input bg-paper p-3.5 text-[15px] leading-snug text-ink"
      >
        {preview.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {error ? <Alert message={error} /> : null}
      <div className="flex flex-col gap-1">
        <Button loading={accept.isPending} disabled={dismiss.isPending} onClick={yes}>
          Let&rsquo;s try it
        </Button>
        <Button variant="secondary" disabled={accept.isPending} onClick={onAdjust}>
          Adjust
        </Button>
        <Button
          variant="text"
          className="text-stone"
          loading={dismiss.isPending}
          disabled={accept.isPending}
          onClick={no}
        >
          Not this one
        </Button>
      </div>
    </Sheet>
  );
}

function Adjust({
  idea,
  onClose,
  onBack,
  partner,
}: {
  idea: ChallengeSuggestion;
  onClose: () => void;
  onBack: () => void;
  partner: string;
}) {
  const qc = useQueryClient();
  const tweak = useTweakIdea();
  const accept = useAcceptIdea();
  const [asking, setAsking] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState(false);

  // A rewritten idea replaces the form's starting point: the fields are keyed on its content,
  // so they begin again from the new version without an effect copying props into state.
  const version = JSON.stringify([
    idea.title,
    idea.days,
    idea.unit,
    idea.daily_target,
    idea.kind,
    idea.prompts,
  ]);

  const ask = () => {
    const request = asking.trim();
    if (!request) return;
    setError(null);
    tweak.mutate(
      { id: idea.id, request },
      {
        onSuccess: (next) => {
          qc.setQueryData(keys.challengeSuggestion, next);
          setAsking("");
          setTyped(false);
        },
        onError: (e) => setError(readableMessage(e)),
      },
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      dirty={typed || asking.trim() !== ""}
      title="Make it yours"
      labelledBy="idea-adjust-h"
    >
      <Fields
        key={version}
        idea={idea}
        partner={partner}
        busy={tweak.isPending}
        onTyped={() => setTyped(true)}
        accepting={accept.isPending}
        error={error}
        onBack={onBack}
        onAccept={(input, kind) => {
          setError(null);
          accept.mutate(
            { id: idea.id, input },
            {
              onSuccess: () => {
                notify(doneLine(kind, partner));
                onClose();
              },
              onError: (e) => setError(readableMessage(e)),
            },
          );
        }}
        change={
          <div className="flex flex-col gap-2">
            <BareTextarea
              label="Ask for a change"
              rows={2}
              maxLength={MAX_REQUEST}
              value={asking}
              onChange={(e) => setAsking(e.target.value)}
              placeholder="Shorter, gentler, more about prayer…"
              data-field
              className="min-h-[60px] rounded-input border border-edge bg-surface p-3 text-[16px] focus:border-plum focus:ring-4 focus:ring-plum/15"
            />
            <div className="flex items-center justify-between gap-3">
              <span role="status" className="text-support text-stone">
                {tweak.isPending ? "Rewriting it for you two…" : tweaksLeftLabel(idea.tweaks_left)}
              </span>
              <Button
                variant="secondary"
                loading={tweak.isPending}
                disabled={!asking.trim() || idea.tweaks_left <= 0 || accept.isPending}
                onClick={ask}
              >
                Ask
              </Button>
            </div>
          </div>
        }
      />
    </Sheet>
  );
}

function Fields({
  idea,
  partner,
  busy,
  onTyped,
  accepting,
  error,
  onBack,
  onAccept,
  change,
}: {
  idea: ChallengeSuggestion;
  partner: string;
  busy: boolean;
  /** Something was typed over the idea, so closing should ask first. */
  onTyped: () => void;
  accepting: boolean;
  error: string | null;
  onBack: () => void;
  onAccept: (input: ReturnType<typeof acceptOverrides>, kind: ChallengeKind) => void;
  change: React.ReactNode;
}) {
  const [title, setTitle] = useState(idea.title);
  const [days, setDays] = useState(idea.days);
  const [unit, setUnit] = useState(idea.unit);
  const [target, setTarget] = useState(idea.daily_target != null ? String(idea.daily_target) : "");
  const [kind, setKind] = useState<ChallengeKind>(idea.kind);
  const [when, setWhen] = useState<StartWhen>("today");
  const [date, setDate] = useState(tomorrow);
  const now = today();
  const dateProblem = when === "pick" ? startProblem(date, now) : null;
  const targetNum = target.trim() === "" ? null : Number(target.replace(",", "."));
  const targetProblem =
    idea.measure === "count" &&
    (targetNum === null || !Number.isFinite(targetNum) || targetNum <= 0)
      ? "Pick a number above zero."
      : null;
  const unitProblem =
    idea.measure !== "check" && !unit.trim() ? "Say what is being counted." : null;
  const titleProblem = !title.trim() ? "Give it a name." : null;
  const blocked = Boolean(dateProblem || targetProblem || unitProblem || titleProblem);

  const send = () =>
    onAccept(
      acceptOverrides(idea, {
        title,
        days,
        unit,
        dailyTarget: targetNum,
        kind,
        startedOn: when === "pick" ? startedOnToSend(date, now) : undefined,
      }),
      kind,
    );

  return (
    <>
      {change}
      <hr className="m-0 border-0 border-t border-line" />
      <Field
        label="Name"
        value={title}
        maxLength={80}
        error={titleProblem ?? undefined}
        onChange={(e) => {
          setTitle(e.target.value);
          onTyped();
        }}
      />
      <Stepper
        label="How many days"
        suffix="days"
        value={days}
        min={MIN_IDEA_DAYS}
        max={MAX_IDEA_DAYS}
        onChange={setDays}
      />
      {idea.measure === "count" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Each day"
            inputMode="decimal"
            value={target}
            error={targetProblem ?? undefined}
            onChange={(e) => {
              setTarget(e.target.value);
              onTyped();
            }}
          />
          <Field
            label="Unit"
            value={unit}
            maxLength={20}
            error={unitProblem ?? undefined}
            onChange={(e) => {
              setUnit(e.target.value);
              onTyped();
            }}
          />
        </div>
      ) : null}
      {idea.measure === "log" ? (
        <Field
          label="What you note down"
          value={unit}
          maxLength={20}
          hint="The unit for the number, like kg or pages."
          error={unitProblem ?? undefined}
          onChange={(e) => {
            setUnit(e.target.value);
            onTyped();
          }}
        />
      ) : null}
      <KindChips value={kind} onChange={setKind} />
      <StartsChips
        when={when}
        onWhen={setWhen}
        date={date}
        onDate={setDate}
        error={dateProblem ?? undefined}
      />
      {kind === "together" ? <Para>{partner} will be asked before it begins.</Para> : null}
      {error ? <Alert message={error} /> : null}
      <div className="flex flex-col gap-1">
        <Button loading={accepting} disabled={blocked || busy} onClick={send}>
          {kind === "together" ? `Send to ${partner}` : "Start it"}
        </Button>
        <Button variant="text" disabled={accepting} onClick={onBack}>
          Back to the idea
        </Button>
      </div>
    </>
  );
}

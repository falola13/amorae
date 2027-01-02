"use client";

import type { ComponentType, ReactNode } from "react";

import { Segmented } from "@/components/ui/kit";
import { DraftWords } from "@/features/assist/draft-words";
import { iso } from "@/lib/dates";
import { today } from "@/lib/today";
import type { Kind, PropsOf } from "../blocks/content";
import { limits } from "../registry";
import { useEditing } from "./context";
import { Area, Arrows, IconButton, Line, Small } from "./controls";
import { InPlaceOf, PhotoField, PhotoList } from "./photos";

// What can be typed into each kind of block. Each form is handed its content
// and gives back the whole of it, changed; `typing` groups keystrokes so one
// undo takes back a sentence and not a letter.

type Form<K extends Kind> = {
  p: PropsOf<K>;
  set: (p: PropsOf<K>, typing?: string) => void;
  /** Tells this block's keystrokes from another's. */
  at: string;
};

function List<T>({
  items,
  onChange,
  blank,
  most,
  what,
  children,
}: {
  items: T[];
  onChange: (items: T[], typing?: string) => void;
  blank: () => T;
  most: number;
  what: string;
  children: (item: T, set: (item: T, typing?: string) => void, i: number) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {items.map((item, i) => (
          <li key={i} className="flex flex-col gap-2.5 border-b border-line pb-4">
            <div className="flex items-center">
              <span className="grow text-[15px] font-semibold">
                {what[0].toUpperCase() + what.slice(1)} {i + 1}
              </span>
              <Arrows
                what={`${what} ${i + 1}`}
                first={i === 0}
                last={i === items.length - 1}
                onMove={(by) => {
                  const next = [...items];
                  next.splice(i + by, 0, ...next.splice(i, 1));
                  onChange(next);
                }}
              />
              <IconButton
                icon="trash"
                label={`Remove ${what} ${i + 1}`}
                onClick={() => onChange(items.filter((_, j) => j !== i))}
              />
            </div>
            {children(
              item,
              (next, typing) =>
                onChange(
                  items.map((x, j) => (j === i ? next : x)),
                  typing && `${typing}:${i}`,
                ),
              i,
            )}
          </li>
        ))}
      </ol>
      <div>
        <Small
          icon="plus"
          disabled={items.length >= most}
          onClick={() => onChange([...items, blank()])}
        >
          {items.length >= most ? `That’s all ${most}` : `Add a ${what}`}
        </Small>
      </div>
    </div>
  );
}

const Hero = ({ p, set, at }: Form<"hero">) => (
  <>
    <Area
      rows={2}
      label="Title"
      value={p.title}
      max={limits.title}
      onChange={(title) => set({ ...p, title }, `${at}:title`)}
    />
    <Line
      label="Under it"
      placeholder="Optional"
      value={p.subtitle ?? ""}
      max={limits.caption}
      onChange={(v) => set({ ...p, subtitle: v || undefined }, `${at}:subtitle`)}
    />
    <PhotoField value={p.photo} at={at} onChange={(photo, t) => set({ ...p, photo }, t)} />
    <InPlaceOf theme={useEditing().doc.theme} has={p.photo !== undefined} />
  </>
);

const Letter = ({ p, set, at }: Form<"letter">) => (
  <>
    <Line
      label="Heading"
      placeholder="Optional"
      value={p.heading ?? ""}
      max={limits.title}
      onChange={(v) => set({ ...p, heading: v || undefined }, `${at}:heading`)}
    />
    <Area
      label="Your letter"
      rows={8}
      max={limits.letter}
      hint="Leave an empty line to start a new paragraph."
      value={p.paragraphs.join("\n\n")}
      onChange={(v) => set({ ...p, paragraphs: v.split("\n\n") }, `${at}:letter`)}
    />
    <DraftWords
      kind="letter"
      value={p.paragraphs.join("\n\n")}
      onChange={(v) => set({ ...p, paragraphs: v.split("\n\n") })}
    />
  </>
);

const Gallery = ({ p, set, at }: Form<"gallery">) => (
  <PhotoList value={p.photos} at={at} onChange={(photos, t) => set({ photos }, t)} />
);

const Countdown = ({ p, set, at }: Form<"countdown">) => (
  <Line
    label="Words above the clock"
    placeholder="Until the day itself"
    value={p.label}
    max={limits.title}
    hint="Counts down to your final moment."
    onChange={(label) => set({ label }, `${at}:label`)}
  />
);

const Memory = ({ p, set, at }: Form<"memory">) => (
  <>
    <Line
      label="Title"
      value={p.title}
      max={limits.title}
      onChange={(title) => set({ ...p, title }, `${at}:title`)}
    />
    <Area
      label="What happened"
      rows={5}
      value={p.body}
      max={limits.letter}
      onChange={(body) => set({ ...p, body }, `${at}:body`)}
    />
    <PhotoField value={p.photo} at={at} onChange={(photo, t) => set({ ...p, photo }, t)} />
  </>
);

const Reasons = ({ p, set, at }: Form<"reasons">) => (
  <List
    items={p.items}
    what="reason"
    most={limits.reasons}
    blank={() => ""}
    onChange={(items, t) => set({ items }, t)}
  >
    {(item, change, i) => (
      <Area
        label={`Reason ${i + 1} in your words`}
        rows={2}
        value={item}
        max={limits.reason}
        onChange={(v) => change(v, at)}
      />
    )}
  </List>
);

const Scripture = ({ p, set, at }: Form<"scripture">) => (
  <>
    <Line
      label="Reference"
      placeholder="Ruth 1:16"
      value={p.reference}
      max={limits.title}
      onChange={(reference) => set({ ...p, reference }, `${at}:reference`)}
    />
    <Area
      label="The verse"
      rows={4}
      placeholder="Optional. Type it from your own Bible."
      value={p.verse ?? ""}
      max={limits.letter}
      onChange={(v) => set({ ...p, verse: v || undefined }, `${at}:verse`)}
    />
    <Area
      label="A prayer"
      rows={4}
      placeholder="Optional"
      value={p.prayer ?? ""}
      max={limits.letter}
      onChange={(v) => set({ ...p, prayer: v || undefined }, `${at}:prayer`)}
    />
    <DraftWords kind="prayer" value={p.prayer ?? ""} onChange={(prayer) => set({ ...p, prayer })} />
  </>
);

type Entry = PropsOf<"timeline">["items"][number];

const Timeline = ({ p, set, at }: Form<"timeline">) => (
  <List<Entry>
    items={p.items}
    what="date"
    most={limits.timeline_items}
    blank={() => ({ date: iso(today()), title: "", body: "" })}
    onChange={(items, t) => set({ items }, t)}
  >
    {(item, change) => (
      <>
        <Line
          label="When"
          type="date"
          value={item.date}
          // Half a date is not a date; the last whole one stays until there is another.
          onChange={(date) => date && change({ ...item, date })}
        />
        <Line
          label="What it was"
          value={item.title}
          max={limits.title}
          onChange={(title) => change({ ...item, title }, `${at}:title`)}
        />
        <Area
          label="A few words"
          rows={2}
          value={item.body}
          max={limits.reason}
          onChange={(body) => change({ ...item, body }, `${at}:body`)}
        />
        <PhotoField
          value={item.photo}
          at={at}
          onChange={(photo, t) => change({ ...item, photo }, t)}
        />
      </>
    )}
  </List>
);

const sealed = (outside: string) =>
  function Sealed({ p, set, at }: Form<"envelope" | "gift" | "scratch">) {
    return (
      <>
        <Line
          label={outside}
          value={p.label}
          max={limits.title}
          onChange={(label) => set({ ...p, label }, `${at}:label`)}
        />
        <Area
          label="What’s inside"
          rows={4}
          value={p.message}
          max={limits.letter}
          onChange={(message) => set({ ...p, message }, `${at}:message`)}
        />
        <DraftWords kind="note" value={p.message} onChange={(message) => set({ ...p, message })} />
      </>
    );
  };

const Final = ({ p, set, at }: Form<"final">) => (
  <>
    <Area
      label="Your last words"
      rows={4}
      value={p.message}
      max={limits.letter}
      onChange={(message) => set({ ...p, message }, `${at}:message`)}
    />
    <DraftWords kind="note" value={p.message} onChange={(message) => set({ ...p, message })} />
    <PhotoField value={p.photo} at={at} onChange={(photo, t) => set({ ...p, photo }, t)} />
    <InPlaceOf last theme={useEditing().doc.theme} has={p.photo !== undefined} />
  </>
);

const Quiz = ({ p, set, at }: Form<"quiz">) => (
  <List
    items={p.questions}
    what="question"
    most={limits.quiz_questions}
    blank={() => ({ question: "", choices: ["", ""], answer_index: 0 })}
    onChange={(questions, t) => set({ questions }, t)}
  >
    {(q, change) => (
      <>
        <Line
          label="The question"
          value={q.question}
          max={limits.caption}
          onChange={(question) => change({ ...q, question }, `${at}:question`)}
        />
        {q.choices.map((c, i) => (
          <div key={i} className="flex items-end gap-1">
            <div className="grow">
              <Line
                label={`Answer ${i + 1}`}
                value={c}
                max={limits.title}
                onChange={(v) =>
                  change(
                    { ...q, choices: q.choices.map((x, j) => (j === i ? v : x)) },
                    `${at}:choice${i}`,
                  )
                }
              />
            </div>
            <IconButton
              icon="trash"
              label={`Remove answer ${i + 1}`}
              disabled={q.choices.length <= 2}
              onClick={() =>
                change({
                  ...q,
                  choices: q.choices.filter((_, j) => j !== i),
                  answer_index:
                    q.answer_index === i ? 0 : q.answer_index - (q.answer_index > i ? 1 : 0),
                })
              }
            />
          </div>
        ))}
        {q.choices.length < limits.quiz_choices && (
          <div>
            <Small icon="plus" onClick={() => change({ ...q, choices: [...q.choices, ""] })}>
              Add an answer
            </Small>
          </div>
        )}
        <p className="m-0 text-support font-semibold text-stone">The right one</p>
        <Segmented
          label="The right answer"
          value={q.answer_index}
          options={q.choices.map((_, i) => ({ value: i, label: String(i + 1) }))}
          onChange={(answer_index) => change({ ...q, answer_index })}
        />
      </>
    )}
  </List>
);

const each: { [K in Kind]: ComponentType<Form<K>> } = {
  hero: Hero,
  letter: Letter,
  gallery: Gallery,
  countdown: Countdown,
  memory: Memory,
  reasons: Reasons,
  scripture: Scripture,
  timeline: Timeline,
  envelope: sealed("On the envelope") as ComponentType<Form<"envelope">>,
  gift: sealed("On the wrapping") as ComponentType<Form<"gift">>,
  scratch: sealed("Above the panel") as ComponentType<Form<"scratch">>,
  final: Final,
  quiz: Quiz,
};

/** A kind and its props always travel together, which TypeScript can't follow here. */
export const forms = each as unknown as Record<Kind, ComponentType<Form<Kind>>>;

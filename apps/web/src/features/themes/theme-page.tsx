"use client";

import Link from "next/link";
import { useState } from "react";

import { Icon } from "@/components/icons";
import {
  Button,
  Ghost,
  Initial,
  Micro,
  Para,
  Row,
  Section,
  StatusMark,
  Tabs,
} from "@/components/ui/kit";
import { useAnswered } from "@/features/prayers/hooks";
import type { Couple, Theme, ThemeEntry, ThemeLine } from "@/lib/api/types";
import { relativeDay } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { ArtworkToOpen } from "./artwork";
import { answeredPoints, KIND_WORD, pointName } from "./derive";
import { EntrySheet, type EntryStart, LineSheet, PointSheet } from "./sheets";

type Tab = "pray" | "reflect" | "journal";

/** At most one sheet is open, and this says which. */
type Open =
  | { sheet: "line"; kind: ThemeLine["kind"]; line?: ThemeLine }
  | { sheet: "point"; point: ThemeLine }
  | ({ sheet: "entry" } & EntryStart)
  | null;

/**
 * One year's theme: the artwork whole, its scripture to read, and then what
 * the two of them do with it: declare and pray, reflect, and write down what came.
 */
export function ThemePage({
  theme,
  couple,
  todayIso,
}: {
  theme: Theme;
  couple: Couple;
  todayIso: string;
}) {
  const [tab, setTab] = useState<Tab>("pray");
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const partner = couple.partner?.display_name.split(" ")[0] ?? "Your partner";
  const declarations = theme.lines.filter((l) => l.kind === "declaration");
  const prayers = theme.lines.filter((l) => l.kind === "prayer");
  const reflections = theme.entries.filter((e) => e.kind === "reflection");
  const journal = theme.entries.filter((e) => e.kind !== "reflection");
  const answered = answeredPoints(theme.entries);
  const card = (e: ThemeEntry) => (
    <EntryCard
      key={e.id}
      entry={e}
      couple={couple}
      todayIso={todayIso}
      point={prayers.find((p) => p.id === e.line_id)}
      onEdit={() => setOpen({ sheet: "entry", kind: e.kind, entry: e })}
    />
  );

  return (
    <>
      <div className="mx-auto mt-2 w-full max-w-[560px]">
        <ArtworkToOpen theme={theme} />
      </div>

      <header className="mt-7">
        <div className="flex items-baseline justify-between gap-3">
          <Micro>Our Season {theme.year}</Micro>
          <Link
            href={routes.themes}
            className="press -my-2 inline-flex min-h-11 shrink-0 items-center text-support font-semibold text-plum no-underline"
          >
            Every season
          </Link>
        </div>
        <h1 className="m-0 mt-2 font-text text-display">{theme.title}</h1>
        <figure className="m-0 mt-3">
          <blockquote
            className="m-0 font-text text-[19px] italic leading-[1.5] text-ink"
            data-selectable
          >
            {theme.scripture.text}
          </blockquote>
          <figcaption className="mt-1.5 text-support font-semibold text-stone">
            {theme.scripture.reference} ({theme.scripture.version})
          </figcaption>
        </figure>
      </header>

      <Tabs
        label="Our Season"
        className="mt-8"
        options={[
          { value: "pray", label: "Pray" },
          { value: "reflect", label: "Reflect" },
          { value: "journal", label: "Journal" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "pray" ? (
        <>
          <Section label="Declarations" className="mt-7">
            {declarations.map((l) => (
              <Declaration
                key={l.id}
                line={l}
                onEdit={() => setOpen({ sheet: "line", kind: "declaration", line: l })}
              />
            ))}
            <Row
              icon="plus"
              title="Add a declaration"
              onClick={() => setOpen({ sheet: "line", kind: "declaration" })}
              trailing={<span />}
              last
            />
          </Section>
          <Section label="Prayer points" className="mt-8">
            {prayers.map((p) => (
              <Row
                key={p.id}
                title={pointName(p)}
                sub={p.title ? p.text : undefined}
                onClick={() => setOpen({ sheet: "point", point: p })}
                trailing={answered.has(p.id) ? <StatusMark done label="Answered" /> : undefined}
              />
            ))}
            <Row
              icon="plus"
              title="Add a prayer point"
              onClick={() => setOpen({ sheet: "line", kind: "prayer" })}
              trailing={<span />}
              last
            />
          </Section>
        </>
      ) : tab === "reflect" ? (
        <section className="mt-7 flex flex-col gap-3">
          {reflections.length === 0 ? (
            <Nothing
              title="What is it saying to you?"
              text={`Write for yourself, or for the two of you. ${partner} only sees what you choose to share.`}
            />
          ) : null}
          <Button icon="pencil" onClick={() => setOpen({ sheet: "entry", kind: "reflection" })}>
            Write a reflection
          </Button>
          {reflections.map(card)}
        </section>
      ) : (
        <section className="mt-7 flex flex-col gap-3">
          {journal.length === 0 ? (
            <Nothing
              title="Nothing written down yet."
              text="When a prayer is answered, or there is something to thank God for, keep it here. You both read it."
            />
          ) : null}
          <Button icon="pencil" onClick={() => setOpen({ sheet: "entry", kind: "answered" })}>
            Write it down
          </Button>
          {journal.map(card)}
          <WeeklyAnswers year={theme.year} />
        </section>
      )}

      {open?.sheet === "line" ? (
        <LineSheet year={theme.year} kind={open.kind} line={open.line} onClose={close} />
      ) : open?.sheet === "point" ? (
        <PointSheet
          point={open.point}
          answered={answered.has(open.point.id)}
          onAnswer={() => setOpen({ sheet: "entry", kind: "answered", lineId: open.point.id })}
          onEdit={() => setOpen({ sheet: "line", kind: "prayer", line: open.point })}
          onClose={close}
        />
      ) : open?.sheet === "entry" ? (
        <EntrySheet
          year={theme.year}
          start={open}
          prayers={prayers}
          partner={partner}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function Nothing({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-1.5 pb-3">
      <Ghost kind="lines" />
      <h2 className="m-0 font-text text-section">{title}</h2>
      <Para>{text}</Para>
    </div>
  );
}

function Declaration({ line, onEdit }: { line: ThemeLine; onEdit: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b border-line py-3.5">
      <div className="grow">
        <p className="m-0 font-text text-[19px] leading-[1.4] text-ink" data-selectable>
          {line.text}
        </p>
        {line.reference ? (
          <div className="mt-1 text-support text-stone">{line.reference}</div>
        ) : null}
      </div>
      {line.ours ? <EditButton label="Edit this declaration" onClick={onEdit} /> : null}
    </div>
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="press -mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-stone"
    >
      <Icon name="pencil" size={18} />
    </button>
  );
}

function EntryCard({
  entry,
  couple,
  todayIso,
  point,
  onEdit,
}: {
  entry: ThemeEntry;
  couple: Couple;
  todayIso: string;
  point?: ThemeLine;
  onEdit: () => void;
}) {
  const mine = entry.author_id === couple.me.id;
  const who = mine ? couple.me : couple.partner;
  return (
    <article className="pebble flex flex-col gap-2 p-[22px]">
      <div className="flex min-h-11 items-center gap-2.5">
        <Initial letter={(who?.display_name ?? "P")[0]} photoUrl={who?.photo_url} size={26} />
        <span className="grow text-support text-stone">
          <span className="font-semibold text-ink">
            {mine ? "You" : (who?.display_name ?? "Your partner")}
          </span>{" "}
          &middot; {relativeDay(entry.date, todayIso)}
        </span>
        {mine ? <EditButton label="Edit this entry" onClick={onEdit} /> : null}
      </div>
      {entry.kind === "reflection" ? null : (
        <Micro>
          {KIND_WORD[entry.kind]}
          {point ? `: ${pointName(point)}` : ""}
        </Micro>
      )}
      <p className="m-0 whitespace-pre-wrap break-words text-bodylg leading-[1.6]" data-selectable>
        {entry.text}
      </p>
      {entry.private ? (
        <div className="flex items-center gap-1.5 text-support text-stone">
          <Icon name="lock" size={16} />
          Only you can read this
        </div>
      ) : null}
    </article>
  );
}

/** The weekly prayers marked answered this same year have a page of their own: the way to it. */
function WeeklyAnswers({ year }: { year: number }) {
  const n = (useAnswered().data ?? []).filter((a) =>
    (a.answered_on ?? a.answered_at ?? "").startsWith(String(year)),
  ).length;
  if (n === 0) return null;
  return (
    <div className="pebble px-[18px] py-1">
      <Row
        icon="check"
        title="From your weekly prayers"
        sub={n === 1 ? `1 answered in ${year}` : `${n} answered in ${year}`}
        href={routes.prayersAnswered}
        last
      />
    </div>
  );
}

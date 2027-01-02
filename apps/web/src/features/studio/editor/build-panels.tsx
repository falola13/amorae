"use client";

import { useState } from "react";

import { Icon } from "@/components/icons";
import { cx, Segmented, SwitchRow } from "@/components/ui/kit";
import { time12 } from "@/lib/dates";
import { artOf } from "../atelier/collection";
import { contents, wordsOf, type Kind } from "../blocks/content";
import { blockEntry, isReading, LAYOUTS, limits } from "../registry";
import { reactionWords } from "../renderer/experience";
import { lookOf, over } from "../renderer/look";
import { blocksOf } from "../renderer/scene";
import { addCalendarDays, calendarDaysBetween, resolveWall } from "../schedule";
import type { Block, Release, Scene } from "../schemas";
import * as c from "./commands";
import { useEditing } from "./context";
import { Arrows, Group, Line, Note, Pick, Small } from "./controls";
import { forms } from "./forms";
import { Frame, nameOf, whenOf } from "./frame";
import { Compare, LookControls } from "./look-controls";
import { ALL_DAYS, hasSlots, SlotPicker, wantedSlots } from "./slots";
import { KIND_NAMES, LAYOUT_NAMES, VARIANT_NAMES } from "./words";

const KINDS = Object.keys(contents) as Kind[];
/** Never the same words twice on one line of an outline. */
export const blockLine = (b: Block) => wordsOf(b)[0]?.slice(0, 80) || "Nothing in it yet";

// --- the whole thing, in order ---

/** `resting` is what the side panel shows when nothing is open in it. */
export function Outline({ resting }: { resting?: boolean }) {
  const { doc, run, show, setChapter, opened, chapter } = useEditing();
  const chapters = c.inOrder(doc.releases);
  return (
    <Frame title="Everything in it" resting={resting}>
      {chapters.map((r) => {
        const locked = opened.has(r.id);
        const scenes: (Scene | null)[] = r.scenes?.length ? r.scenes : [null];
        return (
          <section key={r.id} className="flex flex-col">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setChapter(r.id);
                  show({ on: "chapter", id: r.id });
                }}
                className="press flex min-h-12 min-w-0 grow flex-col justify-center text-left"
              >
                <span
                  className={cx(
                    "truncate font-semibold",
                    chapter === r.id ? "text-plum" : "text-ink",
                  )}
                >
                  {nameOf(r)}
                </span>
                <span className="text-support text-stone">
                  {whenOf(r)}
                  {locked && " · Already opened"}
                </span>
              </button>
              <Icon name={locked ? "lock" : "right"} size={18} className="mr-3 text-stone" />
            </div>
            <ol className="m-0 flex list-none flex-col border-l-2 border-line p-0 pl-4">
              {scenes.map((scene, i) => {
                const ids = scene ? scene.block_ids : r.block_ids;
                return (
                  <li key={scene?.id ?? r.id} className="flex flex-col">
                    {scene && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          setChapter(r.id);
                          show({ on: "scene", release: r.id, id: scene.id });
                        }}
                        className="press min-h-11 text-left text-support font-semibold text-stone"
                      >
                        Part {i + 1} · {LAYOUT_NAMES[scene.layout].name}
                      </button>
                    )}
                    {ids.map((id) => {
                      const b = doc.blocks.find((x) => x.id === id);
                      if (!b) return null;
                      const at = r.block_ids.indexOf(id);
                      return (
                        <div key={id} className="flex items-center">
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => {
                              setChapter(r.id);
                              show({ on: "block", id });
                            }}
                            className="press flex min-h-12 min-w-0 grow flex-col justify-center text-left"
                          >
                            <span className="text-[15px] font-medium">
                              {KIND_NAMES[b.kind].name}
                            </span>
                            <span className="truncate text-support text-stone">{blockLine(b)}</span>
                          </button>
                          {!locked && (
                            <Arrows
                              what={KIND_NAMES[b.kind].name.toLowerCase()}
                              first={
                                at === 0 &&
                                (!r.scenes || r.scenes[0].block_ids.length <= 1 || i === 0)
                              }
                              last={at === r.block_ids.length - 1 && i === scenes.length - 1}
                              onMove={(by) => run((d) => c.nudgeBlock(d, id, by))}
                            />
                          )}
                        </div>
                      );
                    })}
                  </li>
                );
              })}
            </ol>
            {!locked && (
              <div className="pt-2">
                <Small
                  icon="plus"
                  onClick={() => {
                    setChapter(r.id);
                    show({ on: "add", release: r.id });
                  }}
                >
                  Add something
                </Small>
              </div>
            )}
          </section>
        );
      })}
      {chapters.length === 0 && (
        <Note>Nothing yet. A chapter is a date and time, and whatever opens then.</Note>
      )}
      <div>
        <Small icon="calendar" tone="filled" onClick={() => show({ on: "days" })}>
          Add a chapter
        </Small>
      </div>
    </Frame>
  );
}

// --- adding ---

export function AddPanel({ release, scene }: { release: string; scene?: string }) {
  const { add, doc } = useEditing();
  const full = doc.blocks.length >= limits.blocks;
  // A countdown block has nothing to count to until they may know the date.
  const kinds = KINDS.filter((k) => k !== "countdown" || doc.discovery.mode === "countdown");
  return (
    <Frame title="Add something">
      {full && <Note tone="amber">That’s as much as one experience can hold.</Note>}
      <div className="-mt-3 flex flex-col">
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            disabled={full}
            onClick={() => add(k, release, scene)}
            className="press flex min-h-[60px] items-center gap-3 border-b border-line py-2 text-left last:border-b-0 disabled:opacity-45"
          >
            <span className="flex grow flex-col">
              <span className="font-semibold">{KIND_NAMES[k].name}</span>
              <span className="text-support text-stone">{KIND_NAMES[k].about}</span>
            </span>
            <Icon name="plus" size={18} className="text-plum" />
          </button>
        ))}
      </div>
    </Frame>
  );
}

// --- one block ---

export function BlockPanel({ id }: { id: string }) {
  const { doc, run, show, assets, setChapter } = useEditing();
  const [tab, setTab] = useState<"words" | "look">("words");
  const [resetting, setResetting] = useState(false);
  const block = doc.blocks.find((b) => b.id === id);
  const release = c.releaseOf(doc, id);
  if (!block || !release) return null;
  const scene = c.sceneOf(release, id);
  const name = KIND_NAMES[block.kind].name;
  const Form = forms[block.kind];
  const variants = blockEntry(block.kind, block.version)?.variants ?? [];
  const around = over(lookOf(doc.theme, release.appearance), scene?.appearance);
  const places = c.inOrder(doc.releases);
  // Drawn by the style itself, so there is no other arrangement to pick.
  const drawn = artOf(around, scene ? blocksOf(scene, doc.blocks) : [block])?.block.id === id;

  return (
    <Frame title={name} view={tab}>
      <Segmented
        label="What to change"
        value={tab}
        options={[
          { value: "words", label: "What it says" },
          { value: "look", label: "How it looks" },
        ]}
        onChange={setTab}
      />
      {tab === "words" ? (
        <div className="flex flex-col gap-5">
          <Form
            key={id}
            p={block.props}
            at={id}
            set={(props, typing) =>
              run((d) => c.updateBlock(d, id, { props } as Partial<Block>), typing)
            }
          />
        </div>
      ) : (
        <>
          {variants.length > 1 && !drawn && (
            <Group title="Style">
              <Segmented
                label="Style"
                wrap
                value={block.variant}
                options={variants.map((v) => ({ value: v, label: VARIANT_NAMES[v] ?? v }))}
                onChange={(variant) => run((d) => c.updateBlock(d, id, { variant }))}
              />
            </Group>
          )}
          <LookControls
            key={id}
            value={block.appearance}
            inherited={around}
            parent="the rest"
            onChange={(change, typing) =>
              run(
                (d) =>
                  c.updateBlock(d, id, {
                    appearance: c.changeLook(d.blocks.find((b) => b.id === id)?.appearance, change),
                  }),
                typing && `${id}:${typing}`,
              )
            }
          />
          {block.appearance && (
            <div>
              <Small icon="undo" onClick={() => setResetting(true)}>
                Look like the rest again
              </Small>
            </div>
          )}
        </>
      )}
      <Group title="Where it is">
        <div className="flex flex-wrap items-center gap-2">
          <Arrows
            what={name.toLowerCase()}
            first={c.nudgeBlock(doc, id, -1) === doc}
            last={c.nudgeBlock(doc, id, 1) === doc}
            onMove={(by) => run((d) => c.nudgeBlock(d, id, by))}
          />
          <Small
            icon="copy"
            disabled={doc.blocks.length >= limits.blocks}
            onClick={() => run((d) => c.duplicateBlock(d, id))}
          >
            Duplicate
          </Small>
          <Small
            icon="trash"
            tone="red"
            onClick={() => {
              run((d) => c.removeBlock(d, id));
              show(null);
            }}
          >
            Remove
          </Small>
        </div>
        {places.length > 1 && (
          <Pick
            label="Opens with"
            value={release.id}
            options={places.map((r) => ({
              value: r.id,
              label: `${nameOf(r)}, ${time12(r.local_time)}`,
            }))}
            onChange={(to) => {
              run((d) => c.moveBlockTo(d, id, to));
              setChapter(to);
            }}
          />
        )}
      </Group>
      {resetting && (
        <Compare
          title="Look like the rest?"
          before={doc}
          after={c.updateBlock(doc, id, { appearance: undefined })}
          release={release.id}
          assets={assets}
          action="Put it back"
          note="Only the look changes. What it says stays as it is."
          onClose={() => setResetting(false)}
          onApply={() => {
            run((d) => c.updateBlock(d, id, { appearance: undefined }));
            setResetting(false);
          }}
        />
      )}
    </Frame>
  );
}

// --- one part of a chapter ---

export function ScenePanel({ release: releaseId, id }: { release: string; id: string }) {
  const { doc, run, show, assets } = useEditing();
  const [resetting, setResetting] = useState(false);
  const release = doc.releases.find((r) => r.id === releaseId);
  const at = release?.scenes?.findIndex((s) => s.id === id) ?? -1;
  const scene = release?.scenes?.[at];
  if (!release || !scene) return null;
  const count = release.scenes?.length ?? 0;
  const reading = scene.block_ids.some((b) =>
    isReading(doc.blocks.find((x) => x.id === b)?.kind ?? ""),
  );
  const change = (x: Partial<Omit<Scene, "id" | "block_ids">>) =>
    run((d) => c.updateScene(d, releaseId, id, x));
  return (
    <Frame title={`Part ${at + 1} of ${count}`}>
      <Group title="Layout">
        <div className="flex flex-col" role="radiogroup" aria-label="Layout">
          {LAYOUTS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={scene.layout === l}
              onClick={() => change({ layout: l })}
              className="press flex min-h-14 items-center gap-3 border-b border-line py-1.5 text-left last:border-b-0"
            >
              <span className="flex grow flex-col">
                <span
                  className={cx("font-semibold", scene.layout === l ? "text-plum" : "text-ink")}
                >
                  {LAYOUT_NAMES[l].name}
                </span>
                <span className="text-support text-stone">{LAYOUT_NAMES[l].about}</span>
              </span>
              {scene.layout === l && <Icon name="check" size={20} className="text-plum" />}
            </button>
          ))}
        </div>
      </Group>
      <Group title="Moving on">
        <Segmented
          label="What brings the next part"
          value={scene.advance}
          disabled={reading && scene.advance === "manual"}
          options={[
            { value: "manual", label: "When they tap" },
            { value: "timed", label: "By itself" },
          ]}
          onChange={(advance) =>
            change({ advance, dwell_ms: advance === "timed" ? 6000 : undefined })
          }
        />
        {reading && <Note>There are words to read here, so it waits for them.</Note>}
        {scene.advance === "timed" && (
          <Pick
            label="Stays for"
            value={String(scene.dwell_ms ?? 6000)}
            options={[3000, 4000, 6000, 8000, 10000, 15000, 20000, 30000]
              .filter((ms) => ms >= limits.dwell_min_ms && ms <= limits.dwell_max_ms)
              .concat(scene.dwell_ms ?? 6000)
              .filter((ms, i, all) => all.indexOf(ms) === i)
              .sort((a, b) => a - b)
              .map((ms) => ({ value: String(ms), label: `${ms / 1000} seconds` }))}
            onChange={(ms) => change({ dwell_ms: Number(ms) })}
          />
        )}
        <Note>
          Parts are only how a chapter is shown. Everything in it is theirs the moment it opens. To
          keep something back, give it a chapter of its own.
        </Note>
      </Group>
      <Group>
        <div className="flex flex-wrap items-center gap-2">
          <Arrows
            what="this part"
            first={at === 0}
            last={at === count - 1}
            onMove={(by) => run((d) => c.nudgeScene(d, releaseId, id, by))}
          />
          <Small
            icon="copy"
            disabled={doc.blocks.length + scene.block_ids.length > limits.blocks}
            onClick={() => run((d) => c.duplicateScene(d, releaseId, id))}
          >
            Duplicate
          </Small>
          <Small
            onClick={() => {
              run((d) => c.mergeScene(d, releaseId, id));
              show(null);
            }}
          >
            {count === 1
              ? "One plain page again"
              : at === 0
                ? "Join with the next"
                : "Join with the one before"}
          </Small>
        </div>
      </Group>
      <LookControls
        key={id}
        value={scene.appearance}
        inherited={lookOf(doc.theme, release.appearance)}
        parent="the chapter"
        onChange={(x, typing) =>
          run(
            (d) =>
              c.updateScene(d, releaseId, id, {
                appearance: c.changeLook(
                  d.releases.find((r) => r.id === releaseId)?.scenes?.find((s) => s.id === id)
                    ?.appearance,
                  x,
                ),
              }),
            typing && `${id}:${typing}`,
          )
        }
      />
      {scene.appearance && (
        <div>
          <Small icon="undo" onClick={() => setResetting(true)}>
            Look like the chapter again
          </Small>
        </div>
      )}
      {resetting && (
        <Compare
          title="Look like the chapter?"
          before={doc}
          after={c.updateScene(doc, releaseId, id, { appearance: undefined })}
          release={releaseId}
          assets={assets}
          action="Put it back"
          note="Only the look changes. The words and photos stay as they are."
          onClose={() => setResetting(false)}
          onApply={() => {
            change({ appearance: undefined });
            setResetting(false);
          }}
        />
      )}
    </Frame>
  );
}

// --- one chapter ---

const clockShift = (minutes: number) =>
  `UTC${minutes < 0 ? "−" : "+"}${Math.floor(Math.abs(minutes) / 60)}${
    minutes % 60 ? `:${String(Math.abs(minutes) % 60).padStart(2, "0")}` : ""
  }`;

/** What to say when a clock skips a time, or shows it twice. */
export function ClockProblem({
  date,
  time,
  zone,
  offset,
  onOffset,
}: {
  date: string;
  time: string;
  zone: string;
  offset?: number;
  onOffset: (minutes: number) => void;
}) {
  const at = resolveWall(date, time, zone);
  if (at.ok) return null;
  if (at.why === "missing")
    return (
      <Note tone="amber">
        The clocks go forward over that time, so it never happens. Pick another.
      </Note>
    );
  return (
    <div className="flex flex-col gap-2">
      <Note>The clocks go back that night, so this time comes twice. Which one?</Note>
      <Segmented
        label="Which of the two"
        value={offset ?? 0}
        options={at.choices.map((o, i) => ({
          value: o,
          label: `${i === 0 ? "First" : "Second"} (${clockShift(o)})`,
        }))}
        onChange={onOffset}
      />
    </div>
  );
}

export function ChapterPanel({ id }: { id: string }) {
  const { doc, run, show, opened, partner, snap } = useEditing();
  const [removing, setRemoving] = useState(false);
  const [look, setLook] = useState(false);
  const r = doc.releases.find((x) => x.id === id);
  if (!r) return null;
  const locked = opened.has(id);
  const change = (x: Partial<Omit<Release, "id" | "block_ids" | "scenes">>, typing?: string) =>
    run((d) => c.updateRelease(d, id, x), typing && `${id}:${typing}`);
  const reaction = snap.draft.reactions[id];
  if (locked)
    return (
      <Frame title={nameOf(r)}>
        <Note>
          This opened on {whenOf(r)}. {partner} keeps it exactly as it was, so it can’t be changed.
        </Note>
        {reaction && (
          <p className="m-0 text-body">
            {partner} said “{reactionWords(reaction)}”.
          </p>
        )}
      </Frame>
    );
  return (
    <Frame title="Chapter">
      <Group>
        <Line
          label="Name"
          value={r.label}
          max={limits.title}
          placeholder="Optional"
          hint={`${partner} sees this once it opens, never before.`}
          onChange={(label) => change({ label }, "label")}
        />
        <div className="grid grid-cols-2 gap-3">
          <Line
            label="Day"
            type="date"
            value={r.local_date}
            onChange={(local_date) => local_date && change({ local_date })}
          />
          <Line
            label="Time"
            type="time"
            value={r.local_time}
            onChange={(local_time) => local_time && change({ local_time })}
          />
        </div>
        <ClockProblem
          date={r.local_date}
          time={r.local_time}
          zone={doc.timezone}
          offset={r.utc_offset_minutes}
          onOffset={(utc_offset_minutes) => change({ utc_offset_minutes })}
        />
        <div className="border-t border-line">
          <SwitchRow
            label="Tell them when it opens"
            checked={r.notify}
            onChange={(notify) => change({ notify })}
            last
          />
        </div>
        <Note>A notification only says there’s something new from you. Never what it is.</Note>
      </Group>
      <Group title="How it’s shown">
        <div className="flex flex-wrap gap-2">
          <Small
            icon="plus"
            onClick={() => {
              const scene = crypto.randomUUID();
              run((d) => c.addScene(d, id, scene));
              show({ on: "add", release: id, scene });
            }}
          >
            Add a part
          </Small>
          {!r.scenes?.length && r.block_ids.length > 0 && (
            <Small
              onClick={() => {
                // Opened next, so it has to exist by the time the panel looks for it.
                let scene = "";
                run((d) => {
                  const next = c.ensureScenes(d, id);
                  scene = next.releases.find((x) => x.id === id)?.scenes?.[0].id ?? "";
                  return next;
                });
                show({ on: "scene", release: id, id: scene });
              }}
            >
              Choose a layout
            </Small>
          )}
          <Small onClick={() => setLook(!look)}>
            {look ? "Hide its look" : "Give it its own look"}
          </Small>
        </div>
        {look && (
          <LookControls
            value={r.appearance}
            inherited={lookOf(doc.theme)}
            parent="the design"
            onChange={(x, typing) =>
              run(
                (d) =>
                  c.updateRelease(d, id, {
                    appearance: c.changeLook(d.releases.find((y) => y.id === id)?.appearance, x),
                  }),
                typing && `${id}:${typing}`,
              )
            }
          />
        )}
        {r.appearance && (
          <div>
            <Small icon="undo" onClick={() => change({ appearance: undefined })}>
              Look like the design again
            </Small>
          </div>
        )}
      </Group>
      <Group>
        {removing ? (
          <Note tone="amber">
            <span>
              This takes out the chapter and everything you wrote in it. Undo will bring it back.
            </span>
            <span className="flex flex-wrap gap-2">
              <Small
                tone="red"
                onClick={() => {
                  run((d) => c.removeRelease(d, id));
                  show(null);
                }}
              >
                Remove it
              </Small>
              <Small onClick={() => setRemoving(false)}>Keep it</Small>
            </span>
          </Note>
        ) : (
          <div>
            <Small
              icon="trash"
              tone="red"
              onClick={() => {
                if (c.releaseHasWords(doc, id)) setRemoving(true);
                else {
                  run((d) => c.removeRelease(d, id));
                  show(null);
                }
              }}
            >
              Remove this chapter
            </Small>
          </div>
        )}
      </Group>
    </Frame>
  );
}

// --- more chapters ---

export function DaysPanel() {
  const { doc, run, show, setChapter } = useEditing();
  const [how, setHow] = useState<"one" | "daily" | "starter">("one");
  const [label, setLabel] = useState("");
  const [date, setDate] = useState(doc.event_date);
  const [time, setTime] = useState(
    doc.releases.some(
      (r) => r.local_date === doc.event_date && r.local_time === doc.final_local_time,
    )
      ? "08:00"
      : doc.final_local_time,
  );
  const [from, setFrom] = useState(addCalendarDays(doc.event_date, -6));
  const [to, setTo] = useState(doc.event_date);
  const [kind, setKind] = useState<Kind>("letter");

  const [picked, setPicked] = useState(ALL_DAYS);
  const [now] = useState(() => Date.now());
  const when = { date: doc.event_date, time: doc.final_local_time, timezone: doc.timezone };
  const wanted = wantedSlots(doc.occasion, picked, when, now);

  const days = calendarDaysBetween(from, to) + 1;
  const room = limits.releases - doc.releases.length;
  const fresh = c.addSlots(doc, wanted).releases.length - doc.releases.length;
  const count = how === "one" ? 1 : how === "daily" ? Math.max(0, days) : fresh;
  const tooMany = count > room;

  const done = (first?: string) => {
    if (first) setChapter(first);
    show(first ? { on: "add", release: first } : { on: "outline" });
  };

  return (
    <Frame title="Add a chapter">
      <Segmented
        label="How many"
        wrap
        value={how}
        options={[
          { value: "one", label: "One moment" },
          { value: "daily", label: "Every day" },
          ...(hasSlots(doc.occasion)
            ? [{ value: "starter" as const, label: "Suggested days" }]
            : []),
        ]}
        onChange={setHow}
      />
      {how === "one" && (
        <Group>
          <div className="grid grid-cols-2 gap-3">
            <Line label="Day" type="date" value={date} onChange={(v) => v && setDate(v)} />
            <Line label="Time" type="time" value={time} onChange={(v) => v && setTime(v)} />
          </div>
          <Line
            label="Name"
            placeholder="Optional"
            value={label}
            max={limits.title}
            onChange={setLabel}
          />
        </Group>
      )}
      {how === "daily" && (
        <Group>
          <div className="grid grid-cols-2 gap-3">
            <Line label="From" type="date" value={from} onChange={(v) => v && setFrom(v)} />
            <Line label="To" type="date" value={to} onChange={(v) => v && setTo(v)} />
          </div>
          <Line label="At" type="time" value={time} onChange={(v) => v && setTime(v)} />
          <Pick
            label="Start each with"
            value={kind}
            options={KINDS.filter((k) => k !== "countdown").map((k) => ({
              value: k,
              label: KIND_NAMES[k].name,
            }))}
            onChange={setKind}
          />
        </Group>
      )}
      {how === "starter" && (
        <Group>
          <SlotPicker
            occasion={doc.occasion}
            value={picked}
            onChange={setPicked}
            when={when}
            taken={doc.releases}
          />
          <Note>New ones come empty, for you to fill in.</Note>
        </Group>
      )}
      {tooMany && (
        <Note tone="amber">
          One experience can hold {limits.releases} chapters. There’s room for {room} more.
        </Note>
      )}
      {how === "daily" && days < 1 && <Note tone="amber">The last day is before the first.</Note>}
      <div>
        <Small
          icon="plus"
          tone="filled"
          disabled={tooMany || count < 1}
          onClick={() => {
            if (how === "one") {
              const id = crypto.randomUUID();
              run((d) => c.addRelease(d, { date, time, label }, id));
              done(id);
            } else if (how === "daily") {
              const dates = Array.from({ length: days }, (_, i) => addCalendarDays(from, i));
              run((d) => c.addDays(d, dates, time, kind));
              done();
            } else {
              run((d) => c.addSlots(d, wanted));
              done();
            }
          }}
        >
          {how === "one" ? "Add it" : `Add ${count} ${count === 1 ? "chapter" : "chapters"}`}
        </Small>
      </div>
    </Frame>
  );
}

"use client";

import { useRef, useState } from "react";

import { cx, LinkButton, Para, Sheet } from "@/components/ui/kit";
import type { CardDesign, PictureAsk } from "@/features/assist/api";
import { longDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { isBlank, wordsOf } from "../blocks/content";
import * as c from "../editor/commands";
import { useEditing } from "../editor/context";
import { Area, Line, Note, Small } from "../editor/controls";
import { forms } from "../editor/forms";
import { InPlaceOf, newPhoto, PhotoSheet } from "../editor/photos";
import { chapterOf, showsCover } from "../project";
import { limits, MADE, template, type OpeningName } from "../registry";
import { Opening } from "../renderer/opening";
import { blocksOf, SceneView } from "../renderer/scene";
import { chapterScope } from "../renderer/stage";
import { ScopeProvider } from "../renderer/view";
import { planOf } from "../schedule";
import type { Block, Chapter } from "../schemas";
import { DayFields } from "./day-fields";
import { DesignSheet } from "./design-sheet";
import {
  addPart,
  frontOf,
  greetings,
  hasInside,
  mainOf,
  OPENING_CHOICES,
  partName,
  PARTS,
  twoLines,
  type HeroBlock,
} from "./guide";
import { LivePage, Phone } from "./live-page";
import { Lettering, Looks, MakeActions, PartyColours } from "./looks";
import { LIVE, LIVE_TALL, Pills, StepBody, Tile } from "./shell";

type Go = { onNext: () => void };

const useClock = () => {
  const { doc, snap } = useEditing();
  return {
    now: Date.parse(snap.draft.server_now),
    endsAt: planOf(doc).finalAt ?? undefined,
  };
};

// --- 1. the day ---

export function DayStep({ onNext }: Go) {
  const { doc, run, snap, partner } = useEditing();
  const value = { date: doc.event_date, time: doc.final_local_time, zone: doc.timezone };
  return (
    <StepBody live={null} next="Next: the front" onNext={onNext}>
      <h2 className="m-0 font-text text-[22px] font-[500]">When should it open?</h2>
      {snap.draft.source ? (
        <>
          <Para>
            It goes with an event in your calendar: {longDate(doc.event_date)}. To open it at
            another time, change the dates in the full editor.
          </Para>
          <LinkButton variant="secondary" href={routes.studioEdit(snap.draft.id)}>
            Open the full editor
          </LinkButton>
        </>
      ) : (
        <DayFields
          value={value}
          partner={partner}
          onChange={(w) => run((d) => c.rebase(d, w.date, w.zone, w.time))}
        />
      )}
      <Line
        label="Your name for it"
        hint={`Only for your own list. ${partner} never sees it.`}
        value={doc.title}
        max={limits.title}
        onChange={(title) => run((d) => ({ ...d, title }), "title")}
      />
    </StepBody>
  );
}

// --- 2. the front ---

const PLACES = [
  { value: "0", label: "Show the top" },
  { value: "0.5", label: "Middle" },
  { value: "1", label: "Show the bottom" },
];

/** Into sight, once the sheet before it has gone and handed back the focus. */
const bringUp = (el: HTMLElement | null) => {
  if (!el) return;
  const timer = window.setTimeout(() => el.scrollIntoView({ block: "nearest" }), 300);
  return () => window.clearTimeout(timer);
};

/** A photo fills the whole front on these, so words can go straight on it. */
const WHOLE_PAGE = ["snap", "orbit", "bloom", "tide", "candle"].map((k) => `atelier-${k}`);

export function FrontStep({ onNext }: Go) {
  const { doc, run, assets, photos, partner } = useEditing();
  const clock = useClock();
  const [part, setPart] = useState<"look" | "words" | "picture">("look");
  const [choosing, setChoosing] = useState<"choose" | "make" | null>(null);
  const [designing, setDesigning] = useState(false);
  const [idea, setIdea] = useState<PictureAsk>();
  const [last, setLast] = useState<c.MadeLook | null>(null);
  const main = mainOf(doc);
  const hero = frontOf(doc);
  if (!main || !hero) return null;
  const made = c.madeOf(doc.theme) ?? last;
  const starters = greetings(doc.occasion, partner.split(" ")[0]);
  const set = (props: Partial<HeroBlock["props"]>, typing?: string) =>
    run(
      (d) => c.updateBlock(d, hero.id, { props: { ...hero.props, ...props } } as Partial<Block>),
      typing,
    );
  const chapter = chapterOf(doc, main, assets);
  const { title, subtitle = "", photo } = hero.props;
  const src = photo && assets.find((a) => a.id === photo.asset_id)?.url;
  // Their own words stay; only a greeting we wrote makes way for a better one.
  const wordsFor = (d: CardDesign) =>
    (starters.includes(title) || !title.trim() ? d.title : "") || title;
  const frontPhoto = photo && src ? { src: `${src}?w=480`, alt: "" } : undefined;
  return (
    <StepBody
      view={part}
      next="Next: what’s inside"
      onNext={onNext}
      live={
        <Phone className={LIVE} label="The front, as they’ll see it">
          <LivePage chapter={chapter} scene={chapter.scenes[0].id} {...clock} />
        </Phone>
      }
    >
      <MakeActions
        onDesign={() => setDesigning(true)}
        onImage={photos ? () => setChoosing("make") : undefined}
      />
      <Pills
        label="What to change"
        value={part}
        options={[
          { value: "look", label: "Look" },
          { value: "words", label: "Words" },
          { value: "picture", label: "Picture" },
        ]}
        onChange={setPart}
      />
      {part === "look" && (
        <>
          <PartyColours
            theme={doc.theme}
            onPick={(palette_id) => run((d) => c.updateTheme(d, { palette_id }))}
          />
          <Looks
            theme={doc.theme}
            occasion={doc.occasion}
            title={title}
            eyebrow={subtitle}
            photo={frontPhoto}
            made={made}
            onLook={(t) => run((d) => c.applyTemplate(d, t))}
            onMade={(m) => run((d) => c.applyMade(d, m))}
          />
          {idea && !photo && photos && doc.theme.template_id === MADE && (
            <div
              ref={bringUp}
              className="flex shrink-0 flex-col items-start gap-2.5 rounded-[18px] bg-paper p-4"
            >
              <p className="m-0 text-[15px] leading-snug">
                An image would suit this one: {idea.scene}.
              </p>
              <Small
                icon="image"
                onClick={() => {
                  setChoosing("make");
                }}
              >
                Create that image
              </Small>
            </div>
          )}
        </>
      )}
      {part === "words" && (
        <>
          <Area
            label="Big words"
            rows={2}
            value={title}
            max={limits.title}
            hint="Press return to start a second line."
            onChange={(v) => set({ title: v }, "front:title")}
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Words to use">
            {greetings(doc.occasion, partner.split(" ")[0])
              .filter((g) => g !== title)
              .map((g) => (
                <Small key={g} onClick={() => set({ title: g })}>
                  {g.replace("\n", " ")}
                </Small>
              ))}
          </div>
          <Line
            label="Small words"
            placeholder="Optional"
            value={subtitle}
            max={limits.caption}
            onChange={(v) => set({ subtitle: v || undefined }, "front:subtitle")}
          />
          <Lettering
            value={doc.theme.heading_font}
            sample={partner.slice(0, 3)}
            onPick={(heading_font) => run((d) => c.updateTheme(d, { heading_font }))}
          />
        </>
      )}
      {part === "picture" &&
        (photos ? (
          <>
            <div>
              <Small icon="image" onClick={() => setChoosing("choose")}>
                {photo ? "Change the photo" : "Use a photo from your phone"}
              </Small>
            </div>
            <InPlaceOf theme={doc.theme} has={photo !== undefined} />
            {photo ? (
              <>
                <Pills
                  label="Which part of the photo shows"
                  value={String(photo.focal?.y ?? 0.5)}
                  options={PLACES}
                  onChange={(y) => set({ photo: { ...photo, focal: { x: 0.5, y: Number(y) } } })}
                />
                <div>
                  <Small icon="trash" onClick={() => set({ photo: undefined })}>
                    Take the photo off
                  </Small>
                </div>
              </>
            ) : null}
          </>
        ) : (
          <Note>Photos aren’t set up here yet.</Note>
        ))}
      {designing && (
        <DesignSheet
          occasion={doc.occasion}
          eyebrow={subtitle}
          photo={frontPhoto}
          wordsFor={wordsFor}
          onClose={() => setDesigning(false)}
          onUse={(d) => {
            run((x) =>
              c.updateBlock(c.applyMade(x, d), hero.id, {
                props: { ...hero.props, title: wordsFor(d) },
              } as Partial<Block>),
            );
            setLast({ card: d.card, font: d.font, colors: d.colors });
            setIdea(d.picture.scene ? d.picture : undefined);
            setDesigning(false);
          }}
        />
      )}
      {choosing && (
        <PhotoSheet
          many={1}
          start={choosing}
          toFront
          idea={choosing === "make" ? idea : undefined}
          onClose={() => setChoosing(null)}
          onPick={([id], alt, words) => {
            // Every cover needs to say what it shows; they can't be asked here.
            const props = {
              photo: newPhoto(id, alt || "A photo picked for the front"),
              ...(words && { title: twoLines(words) }),
            };
            // They asked for words on a picture, so it gets the whole page.
            const full =
              words && !WHOLE_PAGE.includes(doc.theme.template_id) && template("atelier-snap");
            if (full) {
              notify(
                "Your image fills the page, so the look is now Your photo. Undo takes it back.",
              );
              run((d) =>
                c.applyTemplate(
                  c.updateBlock(d, hero.id, {
                    props: { ...hero.props, ...props },
                  } as Partial<Block>),
                  full,
                ),
              );
            } else set(props);
            setChoosing(null);
          }}
        />
      )}
    </StepBody>
  );
}

// --- 3. inside ---

const STANDINS: Partial<Record<Block["kind"], (name: string) => object>> = {
  letter: (name) => ({ heading: `Dear ${name},`, paragraphs: ["Your words go here."] }),
  final: () => ({ message: "Your last words go here." }),
  reasons: () => ({ items: ["Your first reason goes here."] }),
};

function PartForm({ block }: { block: Block }) {
  const { run } = useEditing();
  const Form = forms[block.kind];
  return (
    <Form
      at={block.id}
      p={block.props}
      set={(props, typing) =>
        run((d) => c.updateBlock(d, block.id, { props } as Partial<Block>), typing)
      }
    />
  );
}

export function InsideStep({ onNext }: Go) {
  const { doc, run, assets, opened, partner } = useEditing();
  const clock = useClock();
  const days = c.inOrder(doc.releases);
  const [dayId, setDay] = useState(() => mainOf(doc)?.id ?? "");
  const [blockId, setBlock] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [missed, setMissed] = useState(false);
  const needs = useRef<HTMLDivElement>(null);
  const day = days.find((r) => r.id === dayId) ?? mainOf(doc);
  if (!day) return null;
  const locked = opened.has(day.id);
  const empty = !hasInside(doc);
  const carryOn = () => {
    if (!empty) return onNext();
    setMissed(true);
    needs.current?.focus();
  };
  const front = frontOf(doc)?.id;
  const parts = day.block_ids.flatMap((id) =>
    id === front ? [] : (doc.blocks.find((b) => b.id === id) ?? []),
  );
  const block = parts.find((b) => b.id === blockId) ?? parts[0];
  const chapter = chapterOf(doc, day, assets);
  const scene = block && chapter.scenes.find((s) => s.block_ids.includes(block.id));
  // An empty page wears its look too, with words that are never saved.
  const stand = block && isBlank(block) ? STANDINS[block.kind]?.(partner.split(" ")[0]) : undefined;
  const waiting = stand && {
    ...chapter,
    blocks: chapter.blocks.map((b) =>
      b.id === block.id ? ({ ...b, props: { ...block.props, ...stand } } as typeof b) : b,
    ),
  };
  const at = block ? parts.indexOf(block) : -1;
  const add = (kind: Parameters<typeof c.newBlock>[1]) => {
    const made = c.newBlock(doc.theme.template_id, kind);
    run((d) => addPart(d, day.id, made));
    setBlock(made.id);
    setAdding(false);
  };
  return (
    <StepBody
      view={block?.id}
      next="Next: how it opens"
      onNext={carryOn}
      live={
        <Phone className={LIVE} label="This page, as they’ll see it">
          {block && scene ? (
            isBlank(block) && !waiting ? (
              <div className="flex h-full flex-col justify-center gap-3 bg-paper px-10 text-center font-sans text-ink">
                <p className="m-0 font-text text-[30px] leading-tight">{partName(block.kind)}</p>
                <p className="m-0 text-[20px] text-stone">What you add below shows up here.</p>
              </div>
            ) : (
              <LivePage
                key={block.id}
                chapter={waiting ?? chapter}
                scene={scene.id}
                follow={wordsOf(block).join("\n")}
                {...clock}
              />
            )
          ) : (
            <div className="flex h-full items-center justify-center bg-paper px-10 text-center text-[22px] text-stone">
              Nothing inside yet
            </div>
          )}
        </Phone>
      }
    >
      {empty && (
        <div ref={needs} tabIndex={-1} role={missed ? "alert" : undefined} className="outline-none">
          <Note tone={missed ? "amber" : "quiet"}>
            {missed
              ? "There’s nothing inside yet, so it can’t be sent. Write something below or add a photo, then carry on."
              : "It needs at least one thing inside before it can be sent: a few words, a photo, anything you like."}
          </Note>
        </div>
      )}
      {days.length > 1 && (
        <Pills
          label="Which day"
          value={day.id}
          options={days.map((r) => ({ value: r.id, label: r.label || longDate(r.local_date) }))}
          onChange={(id) => {
            setDay(id);
            setBlock(null);
          }}
        />
      )}
      <div
        role="group"
        aria-label="What’s inside"
        className="-mx-5 flex shrink-0 gap-2 overflow-x-auto px-5 [scrollbar-width:none]"
      >
        {parts.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-pressed={b.id === block?.id}
            onClick={() => setBlock(b.id)}
            className={cx(
              "press min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold",
              b.id === block?.id ? "bg-plum text-surface" : "bg-paper text-ink",
            )}
          >
            {partName(b.kind)}
          </button>
        ))}
        {!locked && block && (
          <span className="shrink-0">
            <Small icon="plus" onClick={() => setAdding(true)}>
              Add more
            </Small>
          </span>
        )}
      </div>
      {locked ? (
        <Note>{partner} has already opened this one, so it can’t change.</Note>
      ) : block ? (
        <div key={block.id} className="flex flex-col gap-4">
          <PartForm block={block} />
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {at > 0 && scene && (
              <Small onClick={() => run((d) => c.nudgeScene(d, day.id, scene.id, -1))}>
                Move earlier
              </Small>
            )}
            {at < parts.length - 1 && scene && (
              <Small onClick={() => run((d) => c.nudgeScene(d, day.id, scene.id, 1))}>
                Move later
              </Small>
            )}
            <Small
              icon="trash"
              tone="red"
              onClick={() => {
                setBlock(null);
                run((d) => dropPart(d, block.id));
              }}
            >
              Take it out
            </Small>
          </div>
          {!empty && <Note>Leave anything blank and it’s simply left out.</Note>}
        </div>
      ) : (
        <>
          <Note>What should {partner} find when it opens?</Note>
          <div className="flex flex-wrap gap-2">
            <Small icon="pencil" onClick={() => add("letter")}>
              Write a letter
            </Small>
            <Small icon="plus" onClick={() => setAdding(true)}>
              Something else
            </Small>
          </div>
        </>
      )}
      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title="What would you like to add?"
        labelledBy="make-add-h"
      >
        <div className="grid grid-cols-2 gap-2.5 pb-4">
          {PARTS.map((p) => (
            <Tile
              key={p.kind}
              on={false}
              name={p.name}
              about={p.about}
              onPick={() => add(p.kind)}
            />
          ))}
        </div>
      </Sheet>
    </StepBody>
  );
}

/** Out it goes, and the empty page with it. */
const dropPart = (d: Parameters<typeof c.removeBlock>[0], id: string) => {
  const next = c.removeBlock(d, id);
  return {
    ...next,
    releases: next.releases.map((r) =>
      r.scenes?.some((s) => s.block_ids.length === 0)
        ? { ...r, scenes: r.scenes.filter((s) => s.block_ids.length > 0) }
        : r,
    ),
  };
};

// --- 4. how it opens ---

export function PlayOpening({
  chapter,
  name,
  playing,
  from,
  onDone,
}: {
  chapter: Chapter;
  name: Exclude<OpeningName, "none">;
  playing?: boolean;
  from?: string;
  onDone: () => void;
}) {
  const page = (i: number) => {
    const scene = chapter.scenes[i];
    return (
      scene && (
        <SceneView
          scene={scene}
          blocks={blocksOf(scene, chapter.blocks)}
          upTo={1}
          className="grid min-h-full [&>div]:min-h-full"
        />
      )
    );
  };
  return (
    <ScopeProvider value={chapterScope(chapter, { still: true, now: 0 })}>
      <Opening
        name={name}
        from={from}
        playing={playing}
        cover={page(0)}
        inside={page(1)}
        onDone={onDone}
      />
    </ScopeProvider>
  );
}

export function OpeningStep({ onNext }: Go) {
  const { doc, run, assets } = useEditing();
  const clock = useClock();
  const main = mainOf(doc);
  const [turn, setTurn] = useState(0);
  const [done, setDone] = useState(-1);
  if (!main) return null;
  const chapter = chapterOf(doc, main, assets);
  const name = doc.theme.opening ?? "none";
  const shows = chapter.scenes[showsCover(name) && chapter.scenes.length > 1 ? 1 : 0];
  return (
    <StepBody
      next="Next: check and send"
      onNext={onNext}
      live={
        <Phone className={LIVE_TALL} label="How it opens">
          {shows && <LivePage chapter={chapter} scene={shows.id} {...clock} />}
          {name !== "none" && done !== turn && (
            <PlayOpening
              key={`${name}:${turn}`}
              chapter={chapter}
              name={name}
              playing={turn > 0}
              onDone={() => setDone(turn)}
            />
          )}
        </Phone>
      }
    >
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="m-0 font-text text-[20px] font-[500]">Pick one and watch it</h2>
        {name !== "none" && <Small onClick={() => setTurn(turn + 1)}>Play</Small>}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {OPENING_CHOICES.map((o) => (
          <Tile
            key={o.id}
            on={name === o.id}
            name={o.name}
            about={o.about}
            onPick={() => {
              if (name !== o.id) run((d) => c.updateTheme(d, { opening: o.id }));
              setTurn(turn + 1);
            }}
          />
        ))}
      </div>
    </StepBody>
  );
}

"use client";

import { useId, useState, type CSSProperties } from "react";

import { Button, cx, Sheet } from "@/components/ui/kit";
import { assistWrites, type CardDesign, type DesignChange } from "@/features/assist/api";
import { useAssist, useDesignsLeft } from "@/features/assist/hooks";
import { RequestsLeft } from "@/features/assist/left";
import { AssistNotice, AssistReminder } from "@/features/assist/notice";
import { readableMessage } from "@/lib/query/client";
import { useWrite } from "@/lib/query/mutations";
import { useOnline } from "@/lib/query/offline";
import { Artwork } from "../atelier/artwork";
import type { ArtPhoto } from "../atelier/render.mjs";
import { Area, Note, Small } from "../editor/controls";
import { lookStyle } from "../renderer/view";
import { lookOf } from "../renderer/look";
import { template, MADE } from "../registry";
import type { Theme } from "../schemas";
import { artStyle } from "../atelier/collection";
import type { MadeLook } from "../editor/commands";

/** Ways to start, for the ones who don't know what to say. Tapping one writes it in the box. */
const STARTS = [
  "Bright and happy, like a party",
  "Soft colours, like early morning",
  "Deep green and gold, very elegant",
  "Lemons and blue tiles",
  "Like an old cinema poster",
  "Handwritten and simple",
];
const CHANGES: { id: DesignChange; label: string }[] = [
  { id: "colour", label: "More colourful" },
  { id: "calm", label: "Calmer" },
  { id: "bigger", label: "Bigger words" },
  { id: "playful", label: "More playful" },
  { id: "grown-up", label: "More elegant" },
];

/** Called the same on the button and on the sheet it opens. */
export const DESIGN = { card: "Design a card", flyer: "Design this flyer" };

export const themeOfMade = (made: MadeLook): Theme => ({
  ...(template(MADE)!.theme as Theme),
  heading_font: made.font,
  appearance: { colors: made.colors },
  design: made.card,
});

/** A card in a design, small, with the words it would carry. */
export function MadeCover({
  made,
  title,
  eyebrow,
  photo,
}: {
  made: MadeLook;
  title: string;
  eyebrow: string;
  photo?: ArtPhoto;
}) {
  const look = lookOf(themeOfMade(made));
  return (
    <span inert className="block w-full" style={lookStyle(look) as CSSProperties}>
      <Artwork
        thumbnail
        style={artStyle("made", look)}
        scene={{ kind: "cover", title, eyebrow, ...(photo && { photo }) }}
      />
    </span>
  );
}

/** Words in, three finished cards out, to take or to push further. */
export function DesignSheet({
  what = "card",
  occasion,
  wordsFor,
  eyebrow,
  photo,
  onUse,
  onClose,
}: {
  what?: keyof typeof DESIGN;
  occasion: string;
  /** What the front would say in a design: theirs once they've written any. */
  wordsFor: (d: CardDesign) => string;
  eyebrow: string;
  photo?: ArtPhoto;
  onUse: (d: CardDesign) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const status = useAssist().data;
  const online = useOnline();
  const ask = useWrite(assistWrites.design);
  const [notes, setNotes] = useState("");
  const [shown, setShown] = useState<{ designs: CardDesign[] } | null>(null);
  const [at, setAt] = useState(0);
  const chosen = shown?.designs[at];
  const quota = useDesignsLeft(!!status?.words && status.agreed);
  const spent = quota.data?.remaining === 0;
  // Not knowing stops nobody: the server keeps the count.
  const left = quota.data ? (
    <RequestsLeft left={quota.data} what="design" />
  ) : (
    quota.isError && <Note>Couldn’t check how many you have left. You can still try.</Note>
  );

  const send = (change?: DesignChange) =>
    ask.mutate(
      {
        occasion,
        notes,
        ...(change &&
          chosen && {
            change,
            from: { card: chosen.card, font: chosen.font, colors: chosen.colors },
          }),
      },
      {
        onSuccess: (made) => {
          setShown(made);
          setAt(0);
        },
      },
    );
  const wrong = ask.isError && (
    <p role="alert" className="m-0 text-support text-red">
      {readableMessage(ask.error)}
    </p>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      labelledBy={titleId}
      title={shown ? "Which one feels right?" : DESIGN[what]}
    >
      {!status ? null : !status.agreed ? (
        <AssistNotice status={status} instead={{ label: "Back to the looks", onPick: onClose }} />
      ) : shown && chosen ? (
        <div className="flex flex-col gap-5 pb-2" aria-busy={ask.isPending}>
          <div className={cx("flex flex-col gap-3", ask.isPending && "opacity-50")}>
            <div className="mx-auto w-[min(58%,calc(34dvh*9/13))] overflow-hidden rounded-[16px] shadow-lift">
              <MadeCover made={chosen} title={wordsFor(chosen)} eyebrow={eyebrow} photo={photo} />
            </div>
            <p aria-live="polite" className="m-0 text-center font-text text-[19px] font-[500]">
              {chosen.name}
            </p>
            {shown.designs.length > 1 && (
              <div role="group" aria-label="Designs" className="flex justify-center gap-3">
                {shown.designs.map((d, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={d.name}
                    aria-pressed={i === at}
                    disabled={ask.isPending}
                    onClick={() => setAt(i)}
                    className={cx(
                      "press w-[68px] overflow-hidden rounded-[10px]",
                      i === at ? "ring-[3px] ring-plum" : "ring-1 ring-edge/50",
                    )}
                  >
                    <MadeCover made={d} title={wordsFor(d)} eyebrow={eyebrow} photo={photo} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button disabled={ask.isPending} onClick={() => onUse(chosen)}>
            Use this one
          </Button>
          <div className="flex flex-col gap-2.5">
            <span className="text-support font-semibold text-stone">
              Or ask for three more like it
            </span>
            {left}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Change it">
              {CHANGES.map((c) => (
                <Small
                  key={c.id}
                  disabled={ask.isPending || !online || spent}
                  onClick={() => send(c.id)}
                >
                  {c.label}
                </Small>
              ))}
            </div>
          </div>
          {wrong}
          <div className="flex flex-col">
            <Button
              variant="secondary"
              loading={ask.isPending}
              disabled={!online || spent}
              onClick={() => send("more")}
            >
              {ask.isPending ? "Designing. A few seconds" : "Three different ones"}
            </Button>
            <Button variant="text" disabled={ask.isPending} onClick={() => setShown(null)}>
              Edit description
            </Button>
          </div>
          <Note>
            You can change the words, lettering and picture yourself after you choose one.
          </Note>
        </div>
      ) : (
        <div className="flex flex-col gap-5 pb-2">
          <Area
            label="What should it feel like?"
            placeholder="Favourite colour is yellow, and they love the sea"
            hint="Colours, places, things they love. One request gives you three designs to choose from."
            rows={3}
            value={notes}
            max={300}
            disabled={ask.isPending}
            onChange={setNotes}
          />
          {!notes.trim() && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Ideas to start from">
              {STARTS.map((s) => (
                <Small key={s} onClick={() => setNotes(s)}>
                  {s}
                </Small>
              ))}
            </div>
          )}
          {wrong}
          {left}
          <Button
            loading={ask.isPending}
            disabled={!online || spent || !/\p{L}/u.test(notes)}
            onClick={() => send()}
          >
            {ask.isPending
              ? "Designing. This takes a few seconds"
              : online
                ? `Design three ${what}s`
                : "Needs a connection"}
          </Button>
          <AssistReminder status={status} />
        </div>
      )}
    </Sheet>
  );
}

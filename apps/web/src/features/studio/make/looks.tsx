"use client";

import type { CSSProperties } from "react";

import { Icon, type IconName } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import { useAssist, useDesignsLeft, usePictureOptions } from "@/features/assist/hooks";
import { leftLine } from "@/features/assist/left";
import { Artwork } from "../atelier/artwork";
import { artStyle, atelierKey } from "../atelier/collection";
import type { ArtPhoto } from "../atelier/render.mjs";
import type { MadeLook } from "../editor/commands";
import { HEADING_FONTS, MADE, palettes, template, type Template } from "../registry";
import { bebas, caveat, FACES, newsreader } from "../renderer/fonts";
import { lookOf } from "../renderer/look";
import { lookStyle } from "../renderer/view";
import type { Theme } from "../schemas";
import { DESIGN, MadeCover } from "./design-sheet";
import { looksFor } from "./guide";

// How something is made to look, for a surprise's front and for a flyer alike.

/** The two things that can be made for them, side by side, so neither is taken for the other. */
export function MakeActions({
  what = "card",
  onDesign,
  onImage,
}: {
  what?: "card" | "flyer";
  onDesign: () => void;
  onImage?: () => void;
}) {
  const status = useAssist().data;
  const agreed = status?.agreed ?? false;
  const designs = useDesignsLeft(agreed && !!status?.words).data;
  const images = usePictureOptions(agreed && !!status?.pictures).data;
  const both: { name: string; about: string; icon: IconName; left?: string; pick: () => void }[] =
    [];
  if (status?.words)
    both.push({
      name: DESIGN[what],
      about: "A finished layout. You can edit its words.",
      icon: "pencil",
      left: designs && leftLine(designs),
      pick: onDesign,
    });
  if (status?.pictures && onImage)
    both.push({
      name: "Create an image",
      about: "Artwork to put in the layout. No words in it.",
      icon: "image",
      left: images && leftLine(images),
      pick: onImage,
    });
  if (both.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Make it for me"
      className={cx("grid shrink-0 gap-2.5", both.length > 1 && "grid-cols-2")}
    >
      {both.map((b) => (
        <button
          key={b.name}
          type="button"
          onClick={b.pick}
          className="press flex flex-col rounded-[18px] bg-plum-tint px-3 py-3 text-left text-ink"
        >
          <span className="flex items-center gap-1.5 text-[15px] font-bold leading-tight text-plum">
            <Icon name={b.icon} size={18} className="shrink-0" />
            {b.name}
          </span>
          <span className="mt-1 grow text-[13px] leading-snug">{b.about}</span>
          {b.left && <span className="mt-1.5 text-[13px] font-semibold text-stone">{b.left}</span>}
        </button>
      ))}
    </div>
  );
}

/** Every look wearing their own words, so the choice is between real covers. */
export function Looks({
  theme,
  occasion,
  title,
  eyebrow,
  photo,
  made,
  onLook,
  onMade,
}: {
  theme: Theme;
  occasion: string;
  title: string;
  eyebrow: string;
  photo?: ArtPhoto;
  /** The last card designed for them, to come back to after trying another look. */
  made: MadeLook | null;
  onLook: (t: Template) => void;
  onMade: (m: MadeLook) => void;
}) {
  const words = title || "For you";
  const frame = (on: boolean) =>
    cx(
      "block w-full overflow-hidden rounded-[12px]",
      on ? "ring-[3px] ring-plum" : "ring-1 ring-edge/40",
    );
  return (
    <div
      role="group"
      aria-label="Looks"
      className="-mx-5 flex shrink-0 gap-3 overflow-x-auto px-5 pb-1 pt-1 [overflow-anchor:none] [scrollbar-width:none]"
    >
      {made && (
        <button
          type="button"
          aria-pressed={theme.template_id === MADE}
          onClick={() => theme.template_id !== MADE && onMade(made)}
          className="press flex w-[116px] shrink-0 flex-col gap-1.5 text-left"
        >
          <span className={frame(theme.template_id === MADE)}>
            <MadeCover made={made} title={words} eyebrow={eyebrow} photo={photo} />
          </span>
          <span className="text-[14px] font-semibold leading-tight">Made for you</span>
        </button>
      )}
      {looksFor(occasion).map((id) => {
        const t = template(id);
        const key = atelierKey(id, 1);
        if (!t || !key) return null;
        const on = theme.template_id === id;
        const look = lookOf(on ? theme : (t.theme as Theme));
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => !on && onLook(t)}
            className="press flex w-[116px] shrink-0 flex-col gap-1.5 text-left"
          >
            <span inert style={lookStyle(look) as CSSProperties} className={frame(on)}>
              <Artwork
                thumbnail
                style={artStyle(key, look)}
                scene={{ kind: "cover", title: words, eyebrow, ...(photo && { photo }) }}
              />
            </span>
            <span className="text-[14px] font-semibold leading-tight">{t.title}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Colours that suit the one look that can be any colour. */
const LOUD = ["sunshine", "bubblegum", "poolside", "garden-party"];

export function PartyColours({ theme, onPick }: { theme: Theme; onPick: (id: string) => void }) {
  if (theme.template_id !== "atelier-party") return null;
  return (
    <div className="flex items-center gap-3" role="group" aria-label="Colours">
      <span className="text-support font-semibold text-stone">Colours</span>
      {palettes
        .filter((p) => LOUD.includes(p.id))
        .map((p) => (
          <button
            key={p.id}
            type="button"
            aria-label={p.title}
            aria-pressed={theme.palette_id === p.id}
            onClick={() => onPick(p.id)}
            className={cx(
              "press flex size-11 overflow-hidden rounded-full",
              theme.palette_id === p.id
                ? "ring-[3px] ring-plum ring-offset-2 ring-offset-surface"
                : "ring-1 ring-edge",
            )}
          >
            <span className="h-full flex-1" style={{ background: p.colors.paper }} />
            <span className="h-full flex-1" style={{ background: p.colors.accent }} />
          </button>
        ))}
    </div>
  );
}

type Face = (typeof HEADING_FONTS)[number];
const LETTERING: Record<Face, string> = {
  bebas: "Loud",
  manrope: "Clean",
  fraunces: "Warm",
  cormorant: "Elegant",
  newsreader: "Classic",
  caveat: "Handwritten",
};

export function Lettering({
  value,
  sample,
  onPick,
}: {
  value: Face;
  sample: string;
  onPick: (f: Face) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-support font-semibold text-stone">Lettering</span>
      <div
        role="group"
        aria-label="Lettering"
        className={cx(
          "grid grid-cols-3 gap-2",
          bebas.variable,
          caveat.variable,
          newsreader.variable,
        )}
      >
        {HEADING_FONTS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={value === f}
            onClick={() => onPick(f)}
            className={cx(
              "press flex min-h-[68px] flex-col items-center justify-center rounded-[16px] bg-paper",
              value === f && "ring-[3px] ring-plum",
            )}
          >
            <span className="text-[26px] leading-none" style={{ fontFamily: FACES[f] }}>
              {sample}
            </span>
            <span className="mt-1.5 text-[13px] font-medium">{LETTERING[f]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

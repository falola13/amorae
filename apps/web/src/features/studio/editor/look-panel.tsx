"use client";

import { useId, useState } from "react";

import { Button, cx, Field, Segmented, Sheet } from "@/components/ui/kit";
import { readableMessage } from "@/lib/query/client";
import { notify } from "@/lib/store/toast";
import { Artwork } from "../atelier/artwork";
import { designs } from "../atelier/catalog.mjs";
import { atelierKey, artStyle } from "../atelier/collection";
import { studioApi } from "../api";
import { useAddDesign, useDesigns, useSaveDesign } from "../hooks";
import {
  BODY_FONTS,
  HEADING_FONTS,
  MOTIONS,
  limits,
  MADE,
  palette,
  template,
  templates,
  type Template,
} from "../registry";
import { lookOf } from "../renderer/look";
import type { Design, StudioDocument, Theme } from "../schemas";
import * as c from "./commands";
import { useEditing } from "./context";
import { Group, Line, Note, Pick, Small } from "./controls";
import { Frame } from "./frame";
import {
  Compare,
  LookControls,
  OwnColors,
  OwnColorsToggle,
  Palettes,
  Sample,
} from "./look-controls";
import { suggest, type Suggestion } from "./suggest";
import { FONT_NAMES, MOTION_NAMES, optionsOf } from "./words";

const themeOf = (t: Template, x?: Suggestion): Theme => ({
  ...(t.theme as Theme),
  ...(x?.paletteId && { palette_id: x.paletteId }),
  ...(x?.motion && { motion: x.motion }),
  appearance: undefined,
});

export function TemplateCards({
  value,
  ids = templates.map((t) => t.id).filter((id) => id !== MADE || id === value),
  onPick,
}: {
  ids?: string[];
  value?: string;
  onPick: (t: Template) => void;
}) {
  const shown = ids.flatMap((id) => template(id) ?? []);
  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="Style">
      {shown.map((t) => {
        const key = atelierKey(t.id, t.version);
        const look = lookOf(themeOf(t));
        return (
          <div key={t.id} className="relative min-w-0">
            <div
              inert
              className={cx(
                "pointer-events-none w-full overflow-hidden rounded-[14px]",
                key ? "bg-[#131628]" : "h-28",
                value === t.id ? "ring-[3px] ring-plum" : "ring-1 ring-edge/40",
              )}
            >
              {key ? (
                <Artwork
                  thumbnail
                  style={artStyle(key, look)}
                  scene={{
                    kind: "cover",
                    title: designs[key].text.title,
                    eyebrow: designs[key].text.eyebrow,
                  }}
                />
              ) : (
                <Sample look={look} title="For you" />
              )}
            </div>
            <button
              type="button"
              aria-pressed={value === t.id}
              onClick={() => onPick(t)}
              className="press mt-2 flex w-full flex-col text-left after:absolute after:inset-0 after:rounded-[14px]"
            >
              <span className="text-[15px] font-semibold">{t.title}</span>
              <span className="text-[13px] leading-snug text-stone">{t.description}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Words in, ready-made looks out. Says what it is, so nobody thinks it read their letter. */
export function Suggestions({
  onPick,
  stylesOnly,
}: {
  onPick: (s: Suggestion) => void;
  /** Only which style; its colours are chosen later. */
  stylesOnly?: boolean;
}) {
  const [feeling, setFeeling] = useState("");
  const found = suggest(feeling);
  return (
    <div className="flex flex-col gap-3">
      <Line
        label="Describe the feeling"
        placeholder="Elegant, like a magazine"
        value={feeling}
        max={120}
        onChange={setFeeling}
      />
      {found.length > 0 && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <Note>Preset suggestions, matched to your words</Note>
          <div className="flex flex-wrap gap-2">
            {found.map((x) => (
              <Small key={x.templateId} onClick={() => onPick(x)}>
                {template(x.templateId)?.title}
                {!stylesOnly && x.paletteId && `, ${palette(x.paletteId)?.title.toLowerCase()}`}
              </Small>
            ))}
          </div>
        </div>
      )}
      {found.length === 0 && feeling.trim().length > 3 && (
        <Note>No preset matches that yet. Try simple, dramatic, vintage, garden or playful.</Note>
      )}
    </div>
  );
}

type Trying = { title: string; after: StudioDocument; note: string; action: string };

export function LookPanel() {
  const { doc, run, assets, chapter, opened, setChapter } = useEditing();
  const [trying, setTrying] = useState<Trying | null>(null);
  const [own, setOwn] = useState(doc.theme.appearance?.colors !== undefined);
  const theme = doc.theme;
  const changed = c.overrides(doc);
  const atelier = atelierKey(theme.template_id, theme.template_version);
  const release = doc.releases.find((item) => item.id === chapter);
  const canAddPages =
    doc.blocks.length + 3 <= limits.blocks &&
    (release
      ? !opened.has(release.id) && !release.block_ids.length && !release.scenes?.length
      : doc.releases.length === 0);
  const addPages = (sample: boolean) => {
    const id = release?.id ?? crypto.randomUUID();
    run((d) => {
      const target = release
        ? d
        : c.addRelease(d, { date: d.event_date, time: d.final_local_time }, id);
      return c.addAtelierPages(target, id, sample);
    });
    setChapter(id);
  };

  const tryTemplate = (t: Template, x?: Suggestion) => {
    let after = c.applyTemplate(doc, t);
    if (x?.paletteId) after = c.updateTheme(after, { palette_id: x.paletteId });
    if (x?.motion) after = c.updateTheme(after, { motion: x.motion });
    setTrying({
      title: `Try ${t.title}?`,
      after,
      action: "Use this style",
      note: "Your words, photos, captions and dates all stay. Any part you gave its own look keeps it.",
    });
  };

  return (
    <Frame title="Design">
      <Group title="Style">
        <TemplateCards value={theme.template_id} onPick={(t) => tryTemplate(t)} />
        <Suggestions
          onPick={(x) => {
            const t = template(x.templateId);
            if (t) tryTemplate(t, x);
          }}
        />
      </Group>
      {atelier && (
        <Group title="Collection pages">
          {canAddPages && (
            <div className="flex flex-wrap gap-2">
              <Small onClick={() => addPages(true)}>Add cover, sample letter and closing</Small>
              <Small onClick={() => addPages(false)}>Add blank pages</Small>
            </div>
          )}
          <div>
            <Small onClick={() => run((d) => c.updateTheme(d, { quiet: !theme.quiet }))}>
              {theme.quiet ? "Offer opening sound" : "Hide opening sound"}
            </Small>
          </div>
        </Group>
      )}
      <Group title="Colours">
        <Palettes
          value={theme.appearance?.colors ? undefined : theme.palette_id}
          onPick={(palette_id) => run((d) => c.updateTheme(d, { palette_id }))}
        />
        <OwnColorsToggle open={own} onToggle={() => setOwn(!own)}>
          <OwnColors
            value={lookOf(theme).colors}
            onChange={(colors, typing) => run((d) => c.setColors(d, colors), typing)}
          />
        </OwnColorsToggle>
      </Group>
      <Group title="Typefaces">
        <Pick
          label="Titles"
          value={theme.heading_font}
          options={optionsOf(HEADING_FONTS, FONT_NAMES)}
          onChange={(heading_font) => run((d) => c.updateTheme(d, { heading_font }))}
        />
        <Pick
          label="Reading"
          value={theme.body_font}
          options={optionsOf(BODY_FONTS, FONT_NAMES)}
          onChange={(body_font) => run((d) => c.updateTheme(d, { body_font }))}
        />
        <Pick
          label="Arrives by"
          value={theme.motion}
          options={optionsOf(MOTIONS, MOTION_NAMES)}
          onChange={(motion) => run((d) => c.updateTheme(d, { motion }))}
        />
      </Group>
      <LookControls
        value={theme.appearance}
        inherited={lookOf({ ...theme, appearance: undefined })}
        parent="the style"
        theme={{
          intensity: theme.intensity,
          onIntensity: (intensity) => run((d) => c.updateTheme(d, { intensity })),
        }}
        onChange={(x, typing) => run((d) => c.updateThemeLook(d, x), typing)}
      />
      {changed > 0 && (
        <Group title="Parts with their own look">
          <Note>
            {changed === 1 ? "One part looks" : `${changed} parts look`} different from the rest.
          </Note>
          <div>
            <Small
              icon="undo"
              onClick={() =>
                setTrying({
                  title: "Make everything match?",
                  after: c.clearOverrides(doc),
                  action: "Make it all match",
                  note: "Every chapter, part and block goes back to this design. What they say stays.",
                })
              }
            >
              Make everything match
            </Small>
          </div>
        </Group>
      )}
      <MyDesigns onTry={setTrying} />
      {trying && (
        <Compare
          title={trying.title}
          before={doc}
          after={trying.after}
          release={chapter ?? undefined}
          assets={assets}
          action={trying.action}
          note={trying.note}
          onClose={() => setTrying(null)}
          onApply={() => {
            const { after } = trying;
            run(() => after);
            setTrying(null);
          }}
        />
      )}
    </Frame>
  );
}

export const DESIGN_KINDS = {
  style: "Colours and type",
  scene: "One part’s layout",
  starter: "The whole layout",
};

/** Designs kept to use again. They hold how things look and never what they say. */
function MyDesigns({ onTry }: { onTry: (t: Trying) => void }) {
  const { doc, chapter, opened } = useEditing();
  const mine = useDesigns();
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const into = chapter && !opened.has(chapter) ? chapter : undefined;

  const open = async (id: string, name: string) => {
    setLoading(id);
    try {
      const { design } = await studioApi.design(id);
      if (design.kind !== "style" && !into) {
        notify("Open a chapter that hasn’t been sent yet, then try again.");
        return;
      }
      onTry({
        title: `Use ${name}?`,
        after: c.applyDesign(doc, design, into),
        action: "Use this design",
        note:
          design.kind === "style"
            ? "Colours, type and movement change. Nothing you wrote does."
            : "Empty places are added to the end of this chapter. Nothing you wrote is changed or moved.",
      });
    } catch (e) {
      notify(readableMessage(e));
    } finally {
      setLoading(null);
    }
  };

  return (
    <Group title="My designs">
      {(mine.data ?? []).length > 0 && (
        <div className="flex flex-col">
          {mine.data?.map((d) => (
            <button
              key={d.id}
              type="button"
              disabled={loading !== null}
              onClick={() => void open(d.id, d.name)}
              className="press flex min-h-14 flex-col justify-center border-b border-line text-left last:border-b-0"
            >
              <span className="font-semibold">{d.name}</span>
              <span className="text-support text-stone">
                {loading === d.id ? "Opening" : DESIGN_KINDS[d.kind]}
              </span>
            </button>
          ))}
        </div>
      )}
      {mine.data?.length === 0 && (
        <Note>Keep a look you like, and use it again for something else.</Note>
      )}
      <div>
        <Small icon="bookmark" onClick={() => setSaving(true)}>
          Save this design
        </Small>
      </div>
      {saving && <SaveDesign onClose={() => setSaving(false)} />}
    </Group>
  );
}

function SaveDesign({ onClose }: { onClose: () => void }) {
  const { doc, chapter } = useEditing();
  const add = useAddDesign();
  const save = useSaveDesign();
  const mine = useDesigns();
  const [over, setOver] = useState("");
  const id = useId();
  const [name, setName] = useState("");
  const [what, setWhat] = useState<Design["kind"]>("style");
  // One key for this sheet, so a retry after a lost answer can't save it twice.
  const [key] = useState(() => crypto.randomUUID());
  const from = doc.releases.find((r) => r.id === chapter) ?? doc.releases[0];
  const design =
    what === "style"
      ? c.styleOf(doc)
      : what === "starter"
        ? c.starterOf(doc)
        : from
          ? c.scenePatternOf(doc, from.id, from.scenes?.[0]?.id ?? null)
          : null;
  const same = (mine.data ?? []).filter((d) => d.kind === what);
  const replacing = same.find((d) => d.id === over);
  return (
    <Sheet open title="Save this design" onClose={onClose} labelledBy={id} dirty={name !== ""}>
      <Field label="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      <Segmented
        label="What to keep"
        wrap
        value={what}
        options={[
          { value: "style", label: DESIGN_KINDS.style },
          ...(from ? [{ value: "scene" as const, label: DESIGN_KINDS.scene }] : []),
          ...(from ? [{ value: "starter" as const, label: DESIGN_KINDS.starter }] : []),
        ]}
        onChange={setWhat}
      />
      {same.length > 0 && (
        <Pick
          label="Save as"
          value={replacing?.id ?? ""}
          options={[
            { value: "", label: "A new design" },
            ...same.map((d) => ({ value: d.id, label: `Replace ${d.name}` })),
          ]}
          onChange={(to) => {
            setOver(to);
            setName(same.find((d) => d.id === to)?.name ?? name);
          }}
        />
      )}
      <Note>Only how it looks. Your words, photos and dates are never saved in a design.</Note>
      <Button
        loading={add.isPending || save.isPending}
        disabled={!name.trim() || !design}
        onClick={() => {
          if (!design) return;
          const result = {
            onSuccess: () => {
              notify("Saved to your designs");
              onClose();
            },
            onError: (e: unknown) => notify(readableMessage(e)),
          };
          const named = { name: name.trim(), design };
          if (replacing)
            save.mutate({ ...named, id: replacing.id, revision: replacing.revision }, result);
          else add.mutate({ ...named, key }, result);
        }}
      >
        {replacing ? "Replace it" : "Save it"}
      </Button>
    </Sheet>
  );
}

"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { Button, Field, Para, Sheet, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { MakePicture } from "@/features/assist/make-picture";
import { clearDraft, readDraft, writeDraft } from "@/lib/drafts";
import { dropFile, keepFile, keptFile } from "@/lib/kept-files";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { FILLS_SCREEN } from "@/lib/hooks/use-keyboard-inset";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { Artwork } from "../atelier/artwork";
import { artStyle, atelierKey } from "../atelier/collection";
import type { ArtPhoto } from "../atelier/render.mjs";
import { madeOf, type MadeLook } from "../editor/commands";
import { Area, IconButton, Line, Note, Small } from "../editor/controls";
import { InPlaceOf } from "../editor/photos";
import { useStudioStatus } from "../hooks";
import { DesignSheet, themeOfMade } from "../make/design-sheet";
import { Phone } from "../make/live-page";
import { Lettering, Looks, MakeActions, PartyColours } from "../make/looks";
import { LIVE, Pills, StepBody } from "../make/shell";
import { PhotoProblem, redraw } from "../media/upload";
import { lookOf } from "../renderer/look";
import { lookStyle } from "../renderer/view";
import { FullPage } from "../screens/received";
import {
  detailsOf,
  fileName,
  flyerFrom,
  HEADLINES,
  LONGEST,
  missingFrom,
  themeFrom,
  type Flyer,
} from "./flyer";
import { pictureOf } from "./picture";

const KEPT = "flyer";

/** The flyer at its own size. What is saved is this, pixel for pixel. */
function FlyerArt({
  flyer,
  photo,
  ref,
}: {
  flyer: Flyer;
  photo?: ArtPhoto;
  ref: React.Ref<HTMLDivElement>;
}) {
  const look = lookOf(flyer.theme);
  const key = atelierKey(flyer.theme.template_id, flyer.theme.template_version);
  if (!key) return null;
  const style = artStyle(key, look);
  const details = detailsOf(flyer);
  const any = details.day || details.time || details.place || details.reply;
  return (
    <div ref={ref} className="at-flyer" style={lookStyle(look) as CSSProperties}>
      <Artwork
        style={style}
        scene={{
          kind: "cover",
          title: flyer.title.trim() ? flyer.title : "Your\nheadline",
          eyebrow: flyer.line.trim(),
          ...(photo && { photo }),
        }}
      />
      {any && <Artwork style={style} scene={details} />}
    </div>
  );
}

export function FlyerScreen() {
  const status = useStudioStatus();
  const { bar } = useGoBack(routes.studio);
  return (
    <QueryState
      queries={[status]}
      loading={
        <FullPage bar={bar}>
          <Skeleton lines={5} />
        </FullPage>
      }
      frame={(notice) => <FullPage bar={bar}>{notice}</FullPage>}
    >
      {() => <Maker />}
    </QueryState>
  );
}

function Maker() {
  const { goBack } = useGoBack(routes.studio);
  const [flyer, setFlyer] = useState<Flyer>(() => flyerFrom(readDraft(KEPT)));
  const [part, setPart] = useState<"details" | "look">("details");
  const [open, setOpen] = useState<"design" | "image" | null>(null);
  const [photo, setPhoto] = useState<string>();
  // Until what was kept has been looked for, the flyer may be missing its photo.
  const [looking, setLooking] = useState(true);
  const [unkept, setUnkept] = useState(false);
  const [last, setLast] = useState<MadeLook | null>(null);
  const [asked, setAsked] = useState(false);
  const [working, setWorking] = useState(false);
  const [done, setDone] = useState<{ file: File; url: string } | null>(null);
  const art = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => writeDraft(KEPT, flyer), [flyer]);
  useEffect(() => {
    let here = true;
    void keptFile(KEPT).then((kept) => {
      if (!here) return;
      // One chosen while this was looking is the one they want.
      if (kept) setPhoto((now) => now ?? URL.createObjectURL(kept));
      setLooking(false);
    });
    return () => void (here = false);
  }, []);
  // Each picture is let go of when another takes its place.
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);
  useEffect(() => () => void (done && URL.revokeObjectURL(done.url)), [done]);

  const set = (change: Partial<Flyer>) => setFlyer((f) => ({ ...f, ...change }));
  const missing = missingFrom(flyer);
  const artPhoto = photo ? { src: photo, alt: "" } : undefined;

  const use = async (file: File) => {
    try {
      const picture = await redraw(file);
      setPhoto(URL.createObjectURL(picture));
      setOpen(null);
      setUnkept(!(await keepFile(KEPT, picture)));
    } catch (e) {
      notify(e instanceof PhotoProblem ? e.message : "That photo didn’t open. Try another one.");
    }
  };
  const takeOff = () => {
    setPhoto(undefined);
    setUnkept(false);
    void dropFile(KEPT);
  };
  const finish = async () => {
    setAsked(true);
    if (missing) return setPart("details");
    if (!art.current || working || looking) return;
    setWorking(true);
    try {
      const blob = await pictureOf(art.current);
      const file = new File([blob], fileName(flyer), { type: "image/jpeg" });
      setDone({ file, url: URL.createObjectURL(blob) });
    } catch {
      notify("The image didn’t come out this time. Try once more.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="flex flex-col bg-bg" style={FILLS_SCREEN}>
      <header className="flex min-h-14 shrink-0 items-center gap-1 bg-bg px-2 lg:mx-auto lg:w-full lg:max-w-[1040px]">
        <IconButton icon="left" label="Back" onClick={goBack} />
        <div>
          <h1 className="m-0 font-text text-[21px] font-[500] leading-tight">Make a flyer</h1>
          <p className="m-0 text-[13px] font-medium text-stone">An image you can send to anyone</p>
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">
        <StepBody
          view={part}
          next={working ? "Getting it ready" : "Preview and download"}
          onNext={() => void finish()}
          live={
            <Phone className={LIVE} tall={640} label="Your flyer">
              <div inert>
                <FlyerArt ref={art} flyer={flyer} photo={artPhoto} />
              </div>
            </Phone>
          }
        >
          <Pills
            label="What to change"
            value={part}
            options={[
              { value: "details", label: "Details" },
              { value: "look", label: "Look" },
            ]}
            onChange={setPart}
          />
          {part === "details" ? (
            <>
              {asked && missing && (
                <p role="alert" className="m-0 text-support font-semibold text-red">
                  {missing}
                </p>
              )}
              <Area
                label="Headline"
                rows={2}
                value={flyer.title}
                max={LONGEST.title}
                placeholder="Birthday dinner"
                onChange={(title) => set({ title })}
              />
              {!flyer.title.trim() && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Headlines to use">
                  {HEADLINES.map((h) => (
                    <Small key={h} onClick={() => set({ title: h })}>
                      {h.replace("\n", " ")}
                    </Small>
                  ))}
                </div>
              )}
              <Line
                label="Small words"
                placeholder="Ada is turning 30"
                value={flyer.line}
                max={LONGEST.line}
                onChange={(line) => set({ line })}
              />
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Day"
                  name="flyer-date"
                  type="date"
                  value={flyer.date}
                  onChange={(e) => set({ date: e.target.value })}
                />
                <Field
                  label="Time"
                  name="flyer-time"
                  type="time"
                  value={flyer.time}
                  onChange={(e) => set({ time: e.target.value })}
                />
              </div>
              <Area
                label="Place"
                rows={2}
                placeholder="The Garden Room, 12 Marina Road"
                value={flyer.place}
                max={LONGEST.place}
                onChange={(place) => set({ place })}
              />
              <Line
                label="RSVP or contact"
                placeholder="RSVP to Ada by 1 March, 0800 000 0000"
                value={flyer.reply}
                max={LONGEST.reply}
                onChange={(reply) => set({ reply })}
              />
              <Note>
                Your words and photo stay on this phone until you start again or sign out. Anyone
                you send the image to can read everything on it.
              </Note>
              <div>
                <Small
                  icon="trash"
                  onClick={() => {
                    clearDraft(KEPT);
                    setFlyer(flyerFrom(null));
                    takeOff();
                    setLast(null);
                    setAsked(false);
                  }}
                >
                  Start again
                </Small>
              </div>
            </>
          ) : (
            <>
              <MakeActions
                what="flyer"
                onDesign={() => setOpen("design")}
                onImage={() => setOpen("image")}
              />
              <PartyColours
                theme={flyer.theme}
                onPick={(palette_id) => set({ theme: { ...flyer.theme, palette_id } })}
              />
              <Looks
                theme={flyer.theme}
                occasion="birthday"
                title={flyer.title}
                eyebrow={flyer.line}
                photo={artPhoto}
                made={madeOf(flyer.theme) ?? last}
                onLook={(t) => set({ theme: themeFrom(t) })}
                onMade={(m) => set({ theme: themeOfMade(m) })}
              />
              <div className="flex flex-wrap gap-2">
                <Small icon="image" onClick={() => input.current?.click()}>
                  {photo ? "Change the photo" : "Use a photo from your phone"}
                </Small>
                {photo && (
                  <Small icon="trash" onClick={takeOff}>
                    Take the photo off
                  </Small>
                )}
              </div>
              {photo && unkept && (
                <Note tone="amber">
                  This phone couldn’t keep your photo. Leaving or reloading will take it off, so
                  download the flyer before you go.
                </Note>
              )}
              <InPlaceOf theme={flyer.theme} has={photo !== undefined} />
              <input
                ref={input}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Photo from this device"
                tabIndex={-1}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void use(file);
                }}
              />
              <Lettering
                value={flyer.theme.heading_font}
                sample="Abc"
                onPick={(heading_font) => set({ theme: { ...flyer.theme, heading_font } })}
              />
            </>
          )}
        </StepBody>
      </main>
      {open === "design" && (
        <DesignSheet
          what="flyer"
          occasion="custom"
          eyebrow={flyer.line}
          photo={artPhoto}
          wordsFor={(d) => flyer.title.trim() || d.title || "Your headline"}
          onClose={() => setOpen(null)}
          onUse={(d) => {
            const made = { card: d.card, font: d.font, colors: d.colors };
            setLast(made);
            set({ theme: themeOfMade(made), title: flyer.title.trim() ? flyer.title : d.title });
            setOpen(null);
          }}
        />
      )}
      <Sheet
        open={open === "image"}
        onClose={() => setOpen(null)}
        title="Create an image"
        labelledBy="flyer-image-h"
      >
        <InPlaceOf theme={flyer.theme} has={photo !== undefined} />
        <MakePicture busy={false} onBack={() => setOpen(null)} onUse={(f) => void use(f)} />
      </Sheet>
      {done && <Finished {...done} onClose={() => setDone(null)} />}
    </div>
  );
}

/** The image itself, so they see what they are about to send. */
function Finished({ file, url, onClose }: { file: File; url: string; onClose: () => void }) {
  const canShare =
    typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  const share = async () => {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        notify("Sharing didn’t open. Download it instead.");
    }
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
  };
  return (
    <Sheet open onClose={onClose} title="Your flyer is ready" labelledBy="flyer-done-h">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt="Your finished flyer"
        className="mx-auto block max-h-[52dvh] rounded-[12px] shadow-lift"
      />
      <div className="flex flex-col gap-1 pb-2">
        {canShare && <Button onClick={() => void share()}>Share it</Button>}
        <Button variant={canShare ? "secondary" : undefined} onClick={save}>
          Download it
        </Button>
        <Button variant="text" onClick={onClose}>
          Keep editing
        </Button>
      </div>
      {canShare && (
        <Para size="support">On an iPhone, Share it then Save Image puts it in your photos.</Para>
      )}
    </Sheet>
  );
}

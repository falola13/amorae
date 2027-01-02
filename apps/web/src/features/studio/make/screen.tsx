"use client";

import { useEffect, useState } from "react";

import { Button, LinkButton, Para, Sheet, Skeleton } from "@/components/ui/kit";
import { QueryState } from "@/components/ui/query-state";
import { useCouple } from "@/features/couple/hooks";
import { useGoBack, useReplace } from "@/lib/hooks/use-go-back";
import { useAskBeforeBack } from "@/lib/hooks/use-overlay";
import { FILLS_SCREEN } from "@/lib/hooks/use-keyboard-inset";
import { routes } from "@/lib/routes";
import { EditingProvider } from "../editor/context";
import { IconButton } from "../editor/controls";
import { SAVING, Trouble } from "../editor/screen";
import { useSession } from "../editor/use-session";
import { useAssets, useExperience, useStudioStatus } from "../hooks";
import { FullPage } from "../screens/received";
import type { Asset, Draft as Saved } from "../schemas";
import { frontOf, prepare, STEPS, whereTo, type StepName } from "./guide";
import { SendStep } from "./send-step";
import { StepHeader } from "./shell";
import { DayStep, FrontStep, InsideStep, OpeningStep } from "./steps";

/** Making a surprise a step at a time. What is already scheduled has the full editor. */
export function MakeScreen({ id, step }: { id: string; step?: string }) {
  const draft = useExperience(id, true);
  const assets = useAssets(id);
  const status = useStudioStatus();
  const { bar } = useGoBack(routes.studio);
  const settled = draft.isFetchedAfterMount || draft.fetchStatus === "paused";
  const waiting = (
    <FullPage bar={bar}>
      <Skeleton lines={5} />
    </FullPage>
  );
  return (
    <QueryState
      queries={[draft, assets, status]}
      loading={waiting}
      frame={(notice) => <FullPage bar={bar}>{notice}</FullPage>}
    >
      {(d, photos, s) =>
        !s.editing ? (
          <FullPage bar={bar}>
            <h1 className="m-0 font-text text-title font-[500]">Changes are paused</h1>
            <Para>
              Studio isn’t taking changes just now. Anything you scheduled will still open on time.
            </Para>
          </FullPage>
        ) : settled ? (
          <Draft
            key={d.id}
            draft={d}
            assets={photos}
            photos={s.photos}
            first={STEPS.find((x) => x === step) ?? whereTo(d.document)}
          />
        ) : (
          waiting
        )
      }
    </QueryState>
  );
}

/** What has been scheduled or stopped is changed in the full editor instead. */
function Draft(props: Parameters<typeof Maker>[0]) {
  const [underway] = useState(props.draft.state !== "draft");
  const replace = useReplace();
  const to = routes.studioEdit(props.draft.id);
  useEffect(() => {
    if (underway) replace(to);
  }, [underway, replace, to]);
  return underway ? null : <Maker {...props} />;
}

function Maker({
  draft,
  assets,
  photos,
  first,
}: {
  draft: Saved;
  assets: Asset[];
  photos: boolean;
  first: StepName;
}) {
  const { session, snap, opened, stuck } = useSession(draft);
  const { goBack } = useGoBack(routes.studio);
  const couple = useCouple().data;
  const partner = couple?.partner?.display_name ?? "Your partner";
  const me = couple?.me.display_name ?? "me";
  const [step, setStep] = useState<StepName>(first);
  const [sheet, setSheet] = useState<"more" | "leaving" | null>(null);
  const doc = snap.document;

  // One begun in the full editor may have no front page yet.
  const ready = frontOf(doc) !== undefined;
  useEffect(() => {
    if (!ready)
      session.run((d) => prepare(d, { name: partner.split(" ")[0], me: me.split(" ")[0] }));
  }, [ready, session, partner, me]);

  const leave = async () => {
    if (await session.flush()) goBack();
    else setSheet("leaving");
  };
  const at = STEPS.indexOf(step);
  // Done: Back goes to Studio rather than through the steps again.
  const sent = snap.draft.state !== "draft";
  const back = () => (at > 0 && !sent ? setStep(STEPS[at - 1]) : void leave());
  useAskBeforeBack((at > 0 && !sent) || stuck, back);
  const next = () => {
    void session.flush();
    setStep(STEPS[at + 1]);
  };

  return (
    <EditingProvider
      value={{
        session,
        snap,
        doc,
        run: (change, typing) => session.run(change, typing),
        assets,
        photos,
        opened,
        partner,
        chapter: null,
        // There is no panel beside this one, and nowhere else to go.
        setChapter: () => undefined,
        show: () => undefined,
        add: () => undefined,
      }}
    >
      <div className="flex flex-col bg-bg" style={FILLS_SCREEN}>
        <StepHeader
          step={step}
          onBack={back}
          note={SAVING[snap.save]}
          trouble={stuck}
          trailing={
            <>
              <IconButton
                icon="undo"
                label="Undo"
                disabled={!snap.canUndo || sent}
                onClick={session.undo}
              />
              <IconButton icon="more" label="More" onClick={() => setSheet("more")} />
            </>
          }
        />
        <Trouble session={session} snap={snap} />
        <main key={step} className="flex min-h-0 flex-1 animate-fade flex-col">
          {step === "day" && <DayStep onNext={next} />}
          {step === "front" && <FrontStep onNext={next} />}
          {step === "inside" && <InsideStep onNext={next} />}
          {step === "opening" && <OpeningStep onNext={next} />}
          {step === "send" && <SendStep onStep={setStep} />}
        </main>
      </div>
      <Sheet
        open={sheet === "more"}
        onClose={() => setSheet(null)}
        title="More"
        labelledBy="make-more-h"
      >
        <Para>It saves as you go. Leave any time and carry on later from the plus button.</Para>
        <div className="flex flex-col gap-1 pb-2">
          <Button onClick={() => void leave()}>Save and finish later</Button>
          <LinkButton variant="text" href={routes.studioEdit(draft.id)}>
            Open the full editor
          </LinkButton>
        </div>
      </Sheet>
      <Sheet
        open={sheet === "leaving"}
        onClose={() => setSheet(null)}
        title="Leave without saving?"
        labelledBy="make-leave-h"
      >
        <Para>Your last changes haven’t reached Amorae, and they aren’t kept on this device.</Para>
        <div className="flex flex-col gap-1">
          <Button
            variant="secondary"
            onClick={() => {
              session.stop();
              goBack();
            }}
          >
            Leave
          </Button>
          <Button variant="text" onClick={() => setSheet(null)}>
            Keep going
          </Button>
        </div>
      </Sheet>
    </EditingProvider>
  );
}

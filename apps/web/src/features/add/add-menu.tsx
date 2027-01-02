"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { Icon, type IconName } from "@/components/icons";
import { Button, Para, Row, Sheet } from "@/components/ui/kit";
import type { Idea } from "@/features/assist/api";
import { Describe } from "@/features/assist/describe";
import { useCouple } from "@/features/couple/hooks";
import { AskForm } from "@/features/home/prayer-request-card";
import { useTodayRequests } from "@/features/prayers/hooks";
import { CarryOn, useDrafts } from "@/features/studio/carry-on";
import { useCanMake } from "@/features/studio/entry-points";
import { JournalComposer } from "@/features/together/components/journal-composer";
import { MemoryComposer } from "@/features/together/components/memory-composer";
import { leavePage } from "@/lib/pwa/back-guard";
import { routes } from "@/lib/routes";
import { useAddMenu } from "@/lib/store/add-menu";
import { useIdea } from "@/lib/store/idea";

type Step = "choose" | "describe" | "memory" | "journal" | "ask" | "photo-failed";

/**
 * The menu's "+": one place to start anything the two of you keep, from any
 * screen. It lives in the app's shell, so what is being written stays open
 * whatever the page behind it does.
 */
export function AddMenu() {
  const { open, hide } = useAddMenu();
  const [step, setStep] = useState<Step>("choose");
  const router = useRouter();
  const path = usePathname();
  const partner = useCouple().data?.partner?.display_name.split(" ")[0];
  const canMake = useCanMake();
  const started = useDrafts(open && canMake).length > 0;
  const requests = useTodayRequests().data;
  const mine = requests?.mine ?? null;

  const close = () => {
    hide();
    setStep("choose");
  };
  const go = (href: string) => {
    if (href !== path) leavePage(() => router.push(href));
    close();
  };
  const at = (s: Step) => open && step === s;
  const carry = (idea: Idea) => {
    const turn = useIdea.getState().give(idea);
    go(
      idea.kind === "surprise" ? routes.studioNew({ idea: turn }) : routes.eventNew({ idea: turn }),
    );
  };
  const rows: { title: string; icon: IconName; pick: () => void }[] = [
    { title: "Type it and we’ll set it up", icon: "note", pick: () => setStep("describe") },
    { title: "Add a plan", icon: "calendar", pick: () => go(routes.eventNew()) },
    { title: "Keep a memory", icon: "image", pick: () => setStep("memory") },
    { title: "Write in the journal", icon: "pencil", pick: () => setStep("journal") },
    { title: "Start a goal", icon: "target", pick: () => go(routes.goalNew) },
  ];
  if (canMake)
    rows.push({ title: "Make a flyer", icon: "image", pick: () => go(routes.studioFlyer) });
  // Not once they have prayed: today's has been answered.
  if (partner && requests && !mine?.prayed_at)
    rows.push({
      title: mine ? "Change what you asked prayer for" : `Ask ${partner} to pray for you`,
      icon: "book",
      pick: () => setStep("ask"),
    });

  return (
    <>
      <Sheet open={at("choose")} onClose={close} title="Add something" labelledBy="add-h">
        {open && canMake && partner ? <CarryOn onGo={go} /> : null}
        {canMake && partner ? (
          <button
            type="button"
            onClick={() => go(routes.studioNew())}
            className="press flex w-full shrink-0 items-center gap-4 rounded-card bg-plum px-5 py-5 text-left text-surface"
          >
            <Icon name="gift" size={28} className="shrink-0" />
            <span className="flex grow flex-col gap-0.5">
              <span className="text-[17px] font-bold">
                {started ? "Start a new surprise" : "Make a surprise"} for {partner}
              </span>
              <span className="text-support">Letters and photos that open when you choose.</span>
            </span>
            <Icon name="right" size={18} className="shrink-0" />
          </button>
        ) : null}
        <div className="pebble shrink-0 px-[18px] py-1">
          {rows.map((r, i) => (
            <Row
              key={r.title}
              icon={r.icon}
              title={r.title}
              onClick={r.pick}
              last={i === rows.length - 1}
              className="!min-h-14"
            />
          ))}
        </div>
      </Sheet>

      <Sheet open={at("describe")} onClose={close} title="Describe it" labelledBy="add-describe-h">
        <Describe canMake={canMake} onIdea={carry} />
      </Sheet>
      <MemoryComposer
        open={at("memory")}
        onClose={close}
        onPhotoFailed={() => setStep("photo-failed")}
      />
      <JournalComposer open={at("journal")} entry={null} onClose={close} />
      {partner ? (
        <Sheet
          open={at("ask")}
          onClose={close}
          title={`Ask ${partner} to pray for you`}
          labelledBy="add-ask-h"
        >
          <AskForm text={mine?.text ?? ""} first={partner} onDone={close} />
        </Sheet>
      ) : null}
      {/* Stays until it is read: the picture still needs adding again. */}
      <Sheet
        open={step === "photo-failed"}
        onClose={close}
        title="The photo didn’t upload"
        labelledBy="add-photo-h"
      >
        <Para>Your memory was saved without it.</Para>
        <Button onClick={close}>Got it</Button>
      </Sheet>
    </>
  );
}

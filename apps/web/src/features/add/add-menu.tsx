"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import type { IconName } from "@/components/icons";
import { Button, Para, Row, Sheet } from "@/components/ui/kit";
import { useCouple } from "@/features/couple/hooks";
import { AskForm } from "@/features/home/prayer-request-card";
import { useTodayRequests } from "@/features/prayers/hooks";
import { JournalComposer } from "@/features/together/components/journal-composer";
import { MemoryComposer } from "@/features/together/components/memory-composer";
import { leavePage } from "@/lib/pwa/back-guard";
import { routes } from "@/lib/routes";
import { useAddMenu } from "@/lib/store/add-menu";

type Step = "choose" | "memory" | "journal" | "ask" | "photo-failed";

/**
 * The menu's middle button: one place to start anything the two of you keep, from any
 * screen. It lives in the app's shell, so what is being written stays open
 * whatever the page behind it does.
 */
export function AddMenu() {
  const { open, hide } = useAddMenu();
  const [step, setStep] = useState<Step>("choose");
  const router = useRouter();
  const path = usePathname();
  const partner = useCouple().data?.partner?.display_name.split(" ")[0];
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
  const rows: { title: string; icon: IconName; pick: () => void }[] = [
    { title: "Add a plan", icon: "calendar", pick: () => go(routes.eventNew()) },
    { title: "Keep a memory", icon: "image", pick: () => setStep("memory") },
    { title: "Write in the journal", icon: "pencil", pick: () => setStep("journal") },
    { title: "Start a goal", icon: "target", pick: () => go(routes.goalNew) },
  ];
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

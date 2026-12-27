"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Icon } from "@/components/icons";
import { SafeTop } from "@/components/layout/screen";
import { Button, Para, Title } from "@/components/ui/kit";
import { Bottom } from "@/components/ui/onboarding-bits";
import { useOnboarding } from "@/features/couple/hooks";
import { routes } from "@/lib/routes";
import { useInstall } from "@/lib/pwa/install";
import { usePush } from "@/lib/pwa/push";

function Preview({ when, text }: { when: string; text: string }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-3.5">
      <div className="text-support font-semibold text-stone">{when}</div>
      <div className="text-[16px] font-medium">{text}</div>
    </div>
  );
}

// Explain first, then ask (spec 19.3). "Not now" is a first-class choice.
export default function NotificationPermissionPage() {
  const router = useRouter();
  const onboarding = useOnboarding();
  const { request } = usePush();
  const { ios, standalone } = useInstall();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const finish = () =>
    onboarding.mutate({ notifications: true }, { onSuccess: () => router.replace(routes.home) });
  const enable = async () => {
    setBusy(true);
    let result: Awaited<ReturnType<typeof request>> = "default";
    try {
      result = await request();
    } catch {
      /* treated as not turned on */
    } finally {
      setBusy(false);
    }
    if (result === "granted") return finish();
    if (ios && !standalone)
      setProblem(
        "On iPhone, add Amorae to your Home Screen first, then turn these on in Settings.",
      );
    else if (result === "denied")
      setProblem("Notifications are blocked. You can allow them in your phone’s settings.");
    else if (result === "unsupported") setProblem("This browser can’t show notifications.");
    else setProblem("Notifications weren’t turned on. You can do that later in Settings.");
  };
  return (
    <>
      <SafeTop />
      <div className="h-11 shrink-0" />
      <div className="flex grow flex-col gap-6 px-6 pt-3">
        <Icon name="bell" size={28} strokeWidth={1.4} className="text-plum" />
        <div className="flex flex-col gap-2">
          <Title>Stay close to what you&rsquo;ve planned</Title>
          <Para>A few calm reminders about your shared life, and nothing else. For example:</Para>
        </div>
        <div className="pebble flex flex-col px-[18px] [&>:last-child]:border-b-0">
          <Preview when="On Sundays" text="Your new prayer week is ready." />
          {/* Notification shows only the plan's name and time (FR-NOTF-005.AC2). */}
          <Preview
            when="Before something you’ve planned"
            text="Dinner at Terra, today at 7:00 pm."
          />
          <Preview
            when="When your partner shares something"
            text="Ada added something to your shared journal."
          />
        </div>
        <Para size="support">You choose which ones you get, anytime, in Settings.</Para>
      </div>
      <Bottom>
        {problem ? (
          <>
            <div role="status">
              <Para size="support">{problem}</Para>
            </div>
            <Button onClick={finish} loading={onboarding.isPending}>
              Continue
            </Button>
          </>
        ) : (
          <>
            <Button onClick={enable} loading={busy || onboarding.isPending}>
              Enable notifications
            </Button>
            <Button variant="text" onClick={finish}>
              Not now
            </Button>
          </>
        )}
      </Bottom>
    </>
  );
}

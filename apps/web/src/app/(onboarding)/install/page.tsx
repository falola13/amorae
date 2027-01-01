"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

import { Icon, type IconName } from "@/components/icons";
import { SafeTop } from "@/components/layout/screen";
import { Button, Para, Title, TopBar } from "@/components/ui/kit";
import { Bottom } from "@/components/ui/onboarding-bits";
import { useCouple, useOnboarding } from "@/features/couple/hooks";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { useInstall } from "@/lib/pwa/install";
import { useUI } from "@/lib/store/ui";

function Step({
  n,
  icon,
  title,
  text,
  last,
}: {
  n: string;
  icon: IconName;
  title: string;
  text: string;
  last?: boolean;
}) {
  return (
    <li
      className={`flex min-h-[76px] items-center gap-4 py-3 ${last ? "" : "border-b border-line"}`}
    >
      <span className="tabular w-[22px] text-support font-semibold text-stone">{n}</span>
      <span className="flex grow flex-col gap-0.5">
        <span className="text-bodylg font-semibold">{title}</span>
        <span className="text-support text-stone">{text}</span>
      </span>
      <span className="flex h-11 w-11 items-center justify-center rounded-input bg-paper">
        <Icon name={icon} size={22} />
      </span>
    </li>
  );
}

// Install guidance per spec 19.2. useSearchParams needs a Suspense boundary.
export default function InstallPage() {
  return (
    <Suspense>
      <Install />
    </Suspense>
  );
}

function Install() {
  const router = useRouter();
  const onboarding = useOnboarding();
  const couple = useCouple();
  const dismissInstall = useUI((s) => s.dismissInstall);
  const { standalone, ios, prompt } = useInstall();
  const { bar } = useGoBack(routes.settings);
  const fromSettings = useSearchParams().get("from") === "settings";
  // Opened to read, not as a signup step: from Settings, or with no space to record progress in.
  const manual = fromSettings || couple.isError;
  const hasSpace = Boolean(couple.data);
  const done = () =>
    onboarding.mutate(
      { install: true },
      { onSuccess: () => router.replace(routes.notificationsSetup) },
    );
  const later = () => {
    dismissInstall();
    onboarding.mutate(
      { install: true, notifications: true },
      { onSuccess: () => router.replace(routes.home) },
    );
  };

  // Mutation runs in an effect, not render body, to avoid double-firing under StrictMode.
  useEffect(() => {
    if (standalone && hasSpace && !manual) done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standalone, hasSpace, manual]);

  return (
    <>
      <SafeTop />
      {fromSettings ? (
        <TopBar {...bar} />
      ) : manual ? (
        <TopBar back="Your space" backHref={routes.couple()} />
      ) : (
        <div className="h-11 shrink-0" />
      )}
      <div className="flex grow flex-col gap-6 px-6 pt-3">
        {standalone ? (
          <div className="flex flex-col gap-2">
            <Title>Amorae is installed.</Title>
            <Para>It&rsquo;s already on this device. There&rsquo;s nothing else to do here.</Para>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <Title>Keep Amorae close.</Title>
              <Para>
                Add Amorae to your Home Screen so it opens like any other app.
                {ios ? " It’s also how your iPhone allows reminders." : ""}
              </Para>
            </div>
            {ios ? (
              <ol className="pebble m-0 list-none px-[18px] py-1">
                <Step n="01" icon="share" title="Tap Share" text="In Safari’s toolbar, below." />
                <Step
                  n="02"
                  icon="addsq"
                  title="Add to Home Screen"
                  text="Scroll the list to find it."
                />
                <Step
                  n="03"
                  icon="check"
                  title="Tap Add"
                  text="Then open Amorae from your Home Screen."
                  last
                />
              </ol>
            ) : prompt ? (
              <Button
                icon="addsq"
                onClick={async () => {
                  await prompt();
                }}
              >
                Install Amorae
              </Button>
            ) : (
              <ol className="pebble m-0 list-none px-[18px] py-1">
                <Step n="01" icon="more" title="Open the menu" text="Your browser’s own menu." />
                <Step
                  n="02"
                  icon="addsq"
                  title="Choose Install"
                  text="It may say Add to Home screen."
                />
                <Step
                  n="03"
                  icon="check"
                  title="Confirm"
                  text="Then open Amorae from its icon."
                  last
                />
              </ol>
            )}
          </>
        )}
      </div>
      <Bottom>
        {manual ? null : (
          <>
            <Button onClick={done} loading={onboarding.isPending}>
              {standalone ? "Continue" : "I’ve added it"}
            </Button>
            {standalone ? null : (
              <Button variant="text" onClick={later}>
                Maybe later
              </Button>
            )}
          </>
        )}
        {ios && !standalone ? (
          <div className="flex items-center justify-center gap-1.5 pt-1 text-support text-stone">
            <Icon name="down" size={16} />
            Share is in the bar below
          </div>
        ) : null}
      </Bottom>
    </>
  );
}

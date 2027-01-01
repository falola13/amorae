"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { Toaster } from "@/components/layout/toaster";
import { Trail } from "@/components/layout/trail";
import { anniversaryWrites } from "@/features/anniversary/writes";
import { birthdayWrites } from "@/features/birthday/writes";
import { newYearWrites } from "@/features/newyear/writes";
import { prayerWrites } from "@/features/prayers/writes";
import { questionWrites } from "@/features/questions/writes";
import { settingsWrites } from "@/features/settings/writes";
import { themeWrites } from "@/features/themes/writes";
import { togetherWrites } from "@/features/together/writes";
import { useKeyboardInset } from "@/lib/hooks/use-keyboard-inset";
import { useInstallPrompt } from "@/lib/pwa/install";
import { createQueryClient } from "@/lib/query/client";
import { registerWrites, type AnyWriteDef } from "@/lib/query/mutations";

// Composition root: the one place that knows every feature's resumable
// writes, so lib/ never has to import one. A new feature adds its writes here.
const resumableWrites: AnyWriteDef[] = [
  ...Object.values(prayerWrites),
  ...Object.values(togetherWrites),
  ...Object.values(settingsWrites),
  ...Object.values(anniversaryWrites),
  ...Object.values(birthdayWrites),
  ...Object.values(questionWrites),
  ...Object.values(newYearWrites),
  ...Object.values(themeWrites),
];

// One QueryClient per browser tab. Client-only state (prayer-mode session,
// install prompt, toasts) lives in the Zustand stores under src/lib/store instead.
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const qc = createQueryClient();
    registerWrites(qc, resumableWrites);
    return qc;
  });
  useKeyboardInset();
  useInstallPrompt();
  return (
    <QueryClientProvider client={client}>
      <Trail />
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}

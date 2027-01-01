import type { Metadata } from "next";

import { Mark } from "@/components/icons";
import { RetryLink } from "./retry-link";

export const metadata: Metadata = { title: "Offline", robots: { index: false } };

// Precached by public/sw.js; bump VERSION there when this changes.
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col items-center justify-center gap-6 px-6 text-center">
      <Mark size={48} className="text-plum" />
      <div className="flex flex-col gap-2">
        <h1 className="m-0 font-text text-[26px] font-[450] leading-[1.15] tracking-[-0.015em]">
          You&rsquo;re offline
        </h1>
        <p className="m-0 max-w-xs text-body text-stone">
          Amorae needs a connection to open. Check your internet, then try again.
        </p>
      </div>
      <RetryLink />
    </main>
  );
}

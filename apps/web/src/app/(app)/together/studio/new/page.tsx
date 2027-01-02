"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { NewScreen } from "@/features/studio/screens/new";
import { ideaFor } from "@/lib/store/idea";

function New() {
  const params = useSearchParams();
  const idea = params.get("idea");
  return (
    <NewScreen
      // A second idea starts the form again.
      key={idea}
      idea={ideaFor(idea, "surprise")}
      event={params.get("event") ?? undefined}
      occasion={params.get("occasion") ?? undefined}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <New />
    </Suspense>
  );
}

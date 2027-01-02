"use client";

import { useParams, useSearchParams } from "next/navigation";

import { MakeScreen } from "@/features/studio/make/screen";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const step = useSearchParams().get("step") ?? undefined;
  return <MakeScreen key={id} id={id} step={step} />;
}

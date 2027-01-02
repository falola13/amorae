"use client";

import { useParams, useSearchParams } from "next/navigation";

import { PreviewScreen } from "@/features/studio/screens/preview";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const chapter = useSearchParams().get("chapter") ?? undefined;
  return <PreviewScreen id={id} chapter={chapter} />;
}

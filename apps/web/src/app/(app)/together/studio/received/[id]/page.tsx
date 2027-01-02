"use client";

import { useParams, useSearchParams } from "next/navigation";

import { ReceivedScreen } from "@/features/studio/screens/received";

export default function ReceivedPage() {
  const { id } = useParams<{ id: string }>();
  return <ReceivedScreen id={id} inside={useSearchParams().has("open")} />;
}

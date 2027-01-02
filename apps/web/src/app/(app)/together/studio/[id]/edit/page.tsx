"use client";

import { useParams, useSearchParams } from "next/navigation";

import { EditorScreen } from "@/features/studio/editor/screen";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const review = useSearchParams().has("review");
  // Keyed, so going from one to another (a copy) never carries edits across.
  return <EditorScreen key={id} id={id} review={review} />;
}

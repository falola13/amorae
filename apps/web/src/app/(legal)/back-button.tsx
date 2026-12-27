"use client";

import { TopBar } from "@/components/ui/kit";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";

// Reached from Settings and from signup, so go back to wherever that was.
export function BackButton() {
  const { bar } = useGoBack(routes.home);
  return <TopBar {...bar} />;
}

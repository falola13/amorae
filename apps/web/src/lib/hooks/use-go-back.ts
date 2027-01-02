"use client";

import { usePathname, useRouter } from "next/navigation";

import { leavePage } from "@/lib/pwa/back-guard";
import { before, useTrail } from "@/lib/store/trail";

const NAMES: Record<string, string> = {
  "/": "Home",
  "/prayers": "Prayers",
  "/history": "Our story",
  "/history/new-year": "New Year letters",
  "/history/season": "Our Season",
  "/history/season/archive": "Every season",
  "/inbox": "Notifications",
  "/settings": "Settings",
  "/settings/couple": "The two of you",
  "/together": "Together",
  "/together/birthday": "Birthdays",
  "/together/birthday/kept": "Birthday",
  "/together/calendar": "Calendar",
  "/together/challenges": "Challenges",
  "/together/events": "Events",
  "/together/goals": "Goals",
  "/together/journal": "Journal",
  "/together/memories": "Memories",
  "/together/milestones": "Important dates",
  "/together/our-day": "Our anniversary",
  "/together/questions": "Past questions",
  "/together/studio": "Studio",
  "/together/studio/archive": "Kept in Studio",
  "/together/studio/designs": "Your designs",
  "/together/studio/received": "For you",
};

/**
 * Back to wherever this screen was opened from, for one with more than one
 * way in. Opened cold (a notification, a reload) there is nothing behind it,
 * so it goes to `fallback`. Spread `bar` on a TopBar; call `goBack` elsewhere.
 */
export function useGoBack(fallback: string) {
  const router = useRouter();
  const path = usePathname();
  const from = useTrail((s) => before(s.paths, path));
  const goBack = () => leavePage(() => (from ? router.back() : router.replace(fallback)));
  return { bar: { back: NAMES[from ?? fallback] ?? "Back", onBack: goBack }, goBack };
}

/** router.replace, for a screen that is done with: safe from a sheet open over it. */
export function useReplace() {
  const router = useRouter();
  return (href: string) => leavePage(() => router.replace(href));
}

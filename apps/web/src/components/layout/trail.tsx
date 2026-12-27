"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";

import { useTrail } from "@/lib/store/trail";

/** Records each screen as it opens, before it is painted, for useGoBack. */
export function Trail() {
  const path = usePathname();
  const visit = useTrail((s) => s.visit);
  useLayoutEffect(() => visit(path), [path, visit]);
  return null;
}

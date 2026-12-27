import { describe, expect, it } from "vitest";

import type { PrayerPoint } from "@/lib/api/types";
import { inOrder } from "./use-drag-reorder";

const points = (...ids: string[]) => ids.map((id) => ({ id }) as PrayerPoint);
const ids = (list: PrayerPoint[]) => list.map((p) => p.id);

describe("inOrder", () => {
  it("puts the prayers in the dragged order", () => {
    expect(ids(inOrder(points("a", "b", "c"), ["c", "a", "b"]))).toEqual(["c", "a", "b"]);
  });

  it("keeps a prayer added after the drag, at the end", () => {
    expect(ids(inOrder(points("a", "b", "new"), ["b", "a"]))).toEqual(["b", "a", "new"]);
  });

  it("drops one deleted since", () => {
    expect(ids(inOrder(points("a", "c"), ["c", "b", "a"]))).toEqual(["c", "a"]);
  });
});

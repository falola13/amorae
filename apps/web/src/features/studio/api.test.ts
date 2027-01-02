import { afterEach, describe, expect, it, vi } from "vitest";

import { http } from "@/lib/api/http";
import { studioApi } from "./api";

const design = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  name: `Design ${n}`,
  revision: 1,
  kind: "style",
  updated_at: "2031-03-14T08:00:00Z",
});

afterEach(() => vi.restoreAllMocks());

describe("studioApi.designs", () => {
  it("reads every page the server sends", async () => {
    const get = vi
      .spyOn(http, "get")
      .mockResolvedValueOnce({ data: { items: [design(1)], next_cursor: "more" } })
      .mockResolvedValueOnce({ data: { items: [design(2)] } });
    expect((await studioApi.designs()).map((d) => d.name)).toEqual(["Design 1", "Design 2"]);
    expect(get).toHaveBeenLastCalledWith("/studio/designs", { params: { cursor: "more" } });
  });
});

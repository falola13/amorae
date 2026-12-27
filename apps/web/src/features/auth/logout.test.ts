import { QueryClient } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { logoutAction } from "./actions";
import { logOut } from "./logout";
import { clearSignedInState } from "@/lib/query/persist";
import { notify } from "@/lib/store/toast";

vi.mock("./actions", () => ({ logoutAction: vi.fn() }));
vi.mock("@/lib/query/persist", () => ({ clearSignedInState: vi.fn() }));
vi.mock("@/lib/store/toast", () => ({ notify: vi.fn() }));

describe("logOut", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps local data when the server can't be reached", async () => {
    vi.mocked(logoutAction).mockRejectedValue(new TypeError("Failed to fetch"));
    await logOut(new QueryClient());
    expect(clearSignedInState).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalled();
  });

  it("clears local data when the logout redirects", async () => {
    vi.mocked(logoutAction).mockImplementation(async () => redirect("/welcome"));
    await expect(logOut(new QueryClient())).rejects.toThrow();
    expect(clearSignedInState).toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});

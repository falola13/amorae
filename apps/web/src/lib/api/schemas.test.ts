import { describe, expect, it } from "vitest";

import { emailSchema, progressSchema } from "./schemas";

const says = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? null : r.error?.issues[0].message;

describe("what a form says back", () => {
  it("tells an empty email apart from a mistyped one", () => {
    expect(says(emailSchema.safeParse("  "))).toBe("Add your email.");
    expect(says(emailSchema.safeParse("ada@home"))).toMatch(/Check for a typo/);
    expect(says(emailSchema.safeParse(" ada@example.test "))).toBeNull();
  });
  it("stops a slip of the thumb on a goal", () => {
    expect(says(progressSchema.safeParse({ amount: 0 }))).toBe("Add an amount above zero.");
    expect(says(progressSchema.safeParse({ amount: 99_999_999_999 }))).toMatch(/too big/);
  });
});

import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "./proxy";

const sentTo = (path: string, cookie?: string) => {
  const res = proxy(
    new NextRequest(`https://amorae.test${path}`, cookie ? { headers: { cookie } } : undefined),
  );
  const to = res.headers.get("location");
  return to && new URL(to).pathname + new URL(to).search;
};

describe("signed out", () => {
  it("opens the welcome screen first", () => expect(sentTo("/")).toBe("/welcome"));
  it("sends a deep link to log in, and back after", () =>
    expect(sentTo("/together/goals")).toBe("/login?next=%2Ftogether%2Fgoals"));
  it("sends an invitation to sign up, and keeps its code", () =>
    expect(sentTo("/join?code=ABC-234")).toBe("/register?next=%2Fjoin%3Fcode%3DABC-234"));
});

it("leaves someone with a session where they are", () =>
  expect(sentTo("/join?code=ABC-234", "amorae_session=x")).toBeNull());

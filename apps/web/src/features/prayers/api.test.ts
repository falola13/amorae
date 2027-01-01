import { expect, it } from "vitest";

import { asWritten } from "./api";

// The API refuses fields it doesn't know, so one answered prayer used to stop
// the whole week from being saved.
it("saves an answered prayer without saying it was answered", () => {
  const point = { id: "p1", title: "Mum", text: "Strength.", position: 0, weekdays: [1, 4] };
  const sent = asWritten({
    ...point,
    answered_at: "2027-01-01T20:19:35Z",
    answered_on: "2027-01-01",
    answered_by: "u1",
    answer_note: "She is home.",
  });
  expect(JSON.parse(JSON.stringify(sent))).toEqual(point);
});

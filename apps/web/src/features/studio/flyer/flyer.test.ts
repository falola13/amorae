import { describe, expect, it } from "vitest";

import { lookOf } from "../renderer/look";
import { blankFlyer, detailsOf, fileName, flyerFrom, missingFrom } from "./flyer";

const dinner = {
  ...blankFlyer(),
  title: "Birthday\ndinner",
  date: "2030-03-16",
  time: "19:00",
  place: " The Garden Room ",
  reply: "RSVP to Ada",
};

describe("a flyer", () => {
  it("reads the day, time, place and who to answer as people say them", () => {
    expect(detailsOf(dinner)).toEqual({
      kind: "details",
      day: "Saturday 16 March",
      time: "7:00 pm",
      place: "The Garden Room",
      reply: "RSVP to Ada",
    });
    expect(detailsOf(blankFlyer())).toMatchObject({ day: "", time: "", place: "", reply: "" });
  });

  it("says what is missing, and nothing once it can go", () => {
    expect(missingFrom(blankFlyer())).toContain("a headline, the day and the place");
    expect(missingFrom({ ...dinner, place: " " })).toContain("Add the place first");
    expect(missingFrom({ ...dinner, time: "", reply: "" })).toBeNull();
  });

  it("comes back as it was left, and starts again when it can't be read", () => {
    expect(flyerFrom(JSON.parse(JSON.stringify(dinner)))).toEqual(dinner);
    expect(flyerFrom({ ...dinner, date: "soon" })).toEqual(blankFlyer());
    expect(flyerFrom(null)).toEqual(blankFlyer());
    expect(lookOf(blankFlyer().theme).atelier).toBe("party");
  });

  it("names the file after the headline", () => {
    expect(fileName(dinner)).toBe("birthday-dinner.jpg");
    expect(fileName({ ...dinner, title: "!!" })).toBe("flyer.jpg");
  });
});

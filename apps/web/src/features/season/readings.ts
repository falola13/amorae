import type { Season } from "./derive";

/** A passage to read together and one thing to pray about. The passage is a
 *  reference, never quoted: you read it in your own Bible. */
export type Reading = { passage: string; prayer: string };

// Weeks one to three: Advent always has at least 22 days, so all 21 are read.
const EARLY: Reading[] = [
  // Hope
  {
    passage: "Isaiah 9:2–7",
    prayer: "Pray for light in whatever feels dark for either of you right now.",
  },
  {
    passage: "Isaiah 40:1–5",
    prayer: "Pray for comfort for someone you both love who is struggling.",
  },
  { passage: "Jeremiah 33:14–16", prayer: "Pray over the promises you are both still waiting on." },
  { passage: "Psalm 25:1–5", prayer: "Ask to be taught patience as you wait together." },
  { passage: "Romans 15:4–13", prayer: "Pray that hope would fill your home this season." },
  {
    passage: "Isaiah 2:1–5",
    prayer: "Pray for peace among the nations, and in the news you read today.",
  },
  { passage: "Lamentations 3:21–26", prayer: "Thank God for one mercy that was new this morning." },
  // Peace
  {
    passage: "Isaiah 11:1–9",
    prayer: "Pray for peace wherever there is quarrelling, at home or in your families.",
  },
  {
    passage: "Luke 1:5–17",
    prayer: "Bring back a prayer you have stopped praying, and pray it again.",
  },
  { passage: "Malachi 3:1–4", prayer: "Ask God to refine what needs refining in each of you." },
  { passage: "Philippians 4:4–7", prayer: "Hand over one worry each, out loud, together." },
  {
    passage: "Isaiah 26:1–4",
    prayer: "Pray for a steady mind for whichever of you is carrying the most.",
  },
  {
    passage: "Luke 3:1–6",
    prayer: "Pray for the paths ahead of you next year to be made straight.",
  },
  { passage: "John 14:25–27", prayer: "Pray for someone you know who is anxious this Christmas." },
  // Joy
  {
    passage: "Zephaniah 3:14–20",
    prayer: "Give thanks for something that made you both laugh this year.",
  },
  {
    passage: "Isaiah 35:1–10",
    prayer: "Pray for someone who is unwell, that they would be strengthened.",
  },
  {
    passage: "Luke 1:39–45",
    prayer: "Pray for a friend who is expecting a child, or longing for one.",
  },
  {
    passage: "Luke 1:46–55",
    prayer: "Name one thing God has done for you two this year, and give thanks.",
  },
  {
    passage: "Psalm 126",
    prayer: "Pray for those sowing in tears, that they would reap with joy.",
  },
  {
    passage: "1 Thessalonians 5:16–24",
    prayer: "Pray to be people who give thanks in everything.",
  },
  { passage: "Isaiah 61:1–3", prayer: "Pray for everyone who is mourning this Christmas." },
];

// Week four (love) runs one to seven days, so it is read from Christmas Eve
// backwards: the last reading always falls on the 24th.
const LAST: Reading[] = [
  {
    passage: "Micah 5:2–5",
    prayer: "Pray over the small places and small beginnings in your life.",
  },
  { passage: "Luke 1:26–38", prayer: "Pray for hearts that say yes, as Mary did." },
  { passage: "Matthew 1:18–25", prayer: "Pray for the courage to trust God when plans change." },
  { passage: "Luke 1:67–79", prayer: "Pray for the families you will see over the holidays." },
  { passage: "1 John 4:7–12", prayer: "Pray that your love for each other would point to his." },
  {
    passage: "Isaiah 7:10–14",
    prayer: "Thank God that he is with us, in this home and in this year.",
  },
  {
    passage: "Luke 2:1–7",
    prayer: "Pray for anyone with no room tonight, and no one to go home to.",
  },
];

// Christmas Day to Epiphany.
const CHRISTMASTIDE: Reading[] = [
  { passage: "Luke 2:8–20", prayer: "Give thanks together for the gift of Jesus." },
  {
    passage: "John 1:1–14",
    prayer: "Pray that the Word made flesh would be seen in how you love.",
  },
  {
    passage: "1 John 1:1–4",
    prayer: "Pray for your church family, and for fellowship that is real.",
  },
  {
    passage: "Matthew 2:13–18",
    prayer: "Pray for children in danger, and families who have fled their homes.",
  },
  {
    passage: "Luke 2:22–35",
    prayer: "Pray for the old and the patient who are still waiting, like Simeon.",
  },
  { passage: "Luke 2:36–38", prayer: "Thank God for the older believers who have prayed for you." },
  { passage: "Psalm 90", prayer: "Look back on the year together, and give thanks for it." },
  { passage: "Isaiah 43:18–19", prayer: "Pray over the year ahead: one hope each, said out loud." },
  { passage: "Proverbs 3:5–6", prayer: "Pray for wisdom in the decisions this year will bring." },
  { passage: "Psalm 121", prayer: "Pray for safety for everyone travelling home." },
  {
    passage: "Colossians 3:12–17",
    prayer: "Pray to be clothed in kindness and patience with each other.",
  },
  { passage: "Ephesians 3:14–21", prayer: "Pray that your love stays rooted, and keeps growing." },
  {
    passage: "Matthew 2:1–12",
    prayer: "Pray that the light you have found would lead others too.",
  },
];

export function readingFor(s: Season): Reading {
  if (s.kind === "christmastide") return CHRISTMASTIDE[s.day - 1];
  if (s.day <= EARLY.length) return EARLY[s.day - 1];
  return LAST[LAST.length - 1 - (s.length - s.day)];
}

/** For the tests: every reading, so none is left unreachable or blank. */
export const allReadings = [...EARLY, ...LAST, ...CHRISTMASTIDE];

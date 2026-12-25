/**
 * A blessing for the birthday: a short prayer in the birthday person's name,
 * and the verse it leans on. Written to be prayed over them by the other
 * one, which also reads well to the one being prayed for.
 *
 * The verse's words are not stored here: they are looked up (KJV, through
 * our own route) and shown only if that works, so a reference is all a new
 * entry needs. Chosen with their context in mind — each of these is said to
 * or about a person, not to a nation in exile.
 */
export interface Blessing {
  /** As shown, e.g. "Psalm 139:13-14". */
  reference: string;
  /** As looked up: anything parseReference understands. */
  lookup: string;
  prayer: (name: string) => string[];
}

export const BLESSINGS: Blessing[] = [
  {
    reference: "Numbers 6:24-26",
    lookup: "Numbers 6:24-26",
    prayer: (n) => [
      `Lord, thank you for ${n}, and for every year you have given.`,
      `Bless this new one. Keep ${n} close, and be gracious in the small things.`,
      `Turn your face toward ${n} on the ordinary days as well as this one, and give ${n} your peace.`,
    ],
  },
  {
    reference: "Psalm 139:13-14",
    lookup: "Psalm 139:13-14",
    prayer: (n) => [
      `Father, you knew ${n} before anyone did.`,
      `Thank you for the way you made ${n}: carefully, on purpose, wonderfully.`,
      `Let this be the year ${n} believes it.`,
    ],
  },
  {
    reference: "Zephaniah 3:17",
    lookup: "Zephaniah 3:17",
    prayer: (n) => [
      `Lord, you are with ${n}, and you delight in ${n}.`,
      `Quiet every worry this year with your love.`,
      `Let ${n} know, deep down, that you rejoice over them.`,
    ],
  },
  {
    reference: "Psalm 20:4",
    lookup: "Psalm 20:4",
    prayer: (n) => [
      `Lord, you know the hopes ${n} carries into this year, even the unspoken ones.`,
      `Give ${n} the desires of a heart that is yours,`,
      `and bring the good plans to good ends.`,
    ],
  },
  {
    reference: "Psalm 90:14",
    lookup: "Psalm 90:14",
    prayer: (n) => [
      `Satisfy ${n} in the morning with your unfailing love,`,
      `so that this year has gladness in it, day after day.`,
      `Thank you for every year so far. Teach us to treasure the next.`,
    ],
  },
  {
    reference: "3 John 1:2",
    lookup: "3 John 1:2",
    prayer: (n) => [
      `Lord, we pray for ${n}’s health this year, in body and in soul.`,
      `Let all go well with ${n}: at home, at work, and at rest,`,
      `even as ${n}’s soul is well with you.`,
    ],
  },
];

/**
 * The same blessing on both phones on the day, and a different one the next
 * year: picked by the year of the birthday, not at random.
 */
export function blessingFor(on: string): Blessing {
  const year = Number(on.slice(0, 4));
  const i = Number.isFinite(year) ? year % BLESSINGS.length : 0;
  return BLESSINGS[i];
}

// Query keys in one place so invalidation stays consistent across features.
export const keys = {
  me: ["me"] as const,
  couple: ["couple"] as const,
  endedCouples: ["couple", "ended"] as const,
  week: ["prayers", "current"] as const,
  /** Prefix of every weekById key, for invalidating all of them at once. */
  weeksById: ["prayers", "week"] as const,
  weekById: (id: string) => ["prayers", "week", id] as const,
  history: ["prayers", "history"] as const,
  answered: ["prayers", "answered"] as const,
  requestsToday: ["prayers", "requests", "today"] as const,
  events: ["events"] as const,
  event: (id: string) => ["events", id] as const,
  goals: ["goals"] as const,
  goal: (id: string) => ["goals", id] as const,
  /** Prefix of every challenge query: the running ones, templates, past, and each by id. */
  challenge: ["challenge"] as const,
  /** Every running challenge, oldest first. */
  challengeActive: ["challenge", "active"] as const,
  /** The open idea for the couple, or null. */
  challengeSuggestion: ["challenge", "suggestion"] as const,
  challengeTemplates: ["challenge", "templates"] as const,
  challengePast: ["challenge", "past"] as const,
  /** Prefix of every challengeById key. */
  challengesById: ["challenge", "by"] as const,
  challengeById: (id: string) => ["challenge", "by", id] as const,
  journal: ["journal"] as const,
  appreciations: ["appreciations"] as const,
  memories: ["memories"] as const,
  milestones: ["milestones"] as const,
  anniversary: ["anniversary"] as const,
  birthday: ["birthday"] as const,
  /** Under the birthday prefix, so refreshing the birthday refreshes its week too. */
  birthdaySurprises: ["birthday", "surprises"] as const,
  /** Birthdays gone by, whole. */
  birthdaysKept: ["birthday", "kept"] as const,
  questionToday: ["questions", "today"] as const,
  questionsPast: ["questions", "past"] as const,
  prefs: ["notifications", "preferences"] as const,
  sessions: ["sessions"] as const,
  inbox: ["notifications", "inbox"] as const,
  /** Prefix of every timeline filter, for invalidating them all. */
  timelineAll: ["timeline"] as const,
  timeline: (filter: string, month?: string) =>
    month ? (["timeline", filter, month] as const) : (["timeline", filter] as const),
  /** Under the timelineAll prefix, so the existing invalidations cover it. */
  timelineMonths: (filter: string) => ["timeline", "months", filter] as const,
  newYear: ["new-year"] as const,
  /** Every year's theme (Our Season), newest first. */
  themes: ["themes"] as const,
  /** One year's theme and what is written under it, under the themes prefix. */
  theme: (year: number) => ["themes", year] as const,
  /** Which years have a book to open. */
  years: ["years"] as const,
  /** One year's book, under the years prefix. */
  year: (year: number) => ["years", year] as const,
  /**
   * Studio. What someone makes and what they are sent are kept apart, each
   * under whose it is (features/studio/hooks.ts adds the reader's ID).
   */
  studio: ["studio"] as const,
  assist: ["assist"] as const,
  assistPictures: ["assist-pictures"] as const,
  assistDesigns: ["assist-designs"] as const,
  assistShared: ["assist-shared"] as const,
  studioStatus: ["studio", "status"] as const,
  studioOwn: ["studio", "own"] as const,
  studioAssets: ["studio", "assets"] as const,
  studioVersions: ["studio", "versions"] as const,
  studioEntries: ["studio", "entries"] as const,
  studioDesigns: ["studio", "designs"] as const,
  studioReceived: ["studio", "received"] as const,
};

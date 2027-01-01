// Every in-app URL, built in one place, so renaming a route is one edit and the compiler finds every caller.

const q = (params: Record<string, string | number | boolean | undefined>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== false) search.set(k, v === true ? "1" : String(v));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
};
const seg = encodeURIComponent;

export const routes = {
  home: "/",

  // Signed out
  welcome: "/welcome",
  login: (opts: { next?: string; expired?: boolean } = {}) =>
    `/login${q({ next: opts.next, reason: opts.expired ? "expired" : undefined })}`,
  register: "/register",
  forgot: "/forgot",
  offline: "/offline",
  terms: "/terms",
  privacy: "/privacy",

  // Onboarding
  couple: (opts: { fresh?: boolean } = {}) => `/couple${q({ fresh: opts.fresh })}`,
  invite: "/invite",
  join: (opts: { code?: string } = {}) => `/join${q({ code: opts.code })}`,
  install: "/install",
  notificationsSetup: "/notifications",
  // Not /notifications — that path is the onboarding step above.
  inbox: "/inbox",

  // Prayers
  prayers: "/prayers",
  prayer: (id: string) => `/prayers/${seg(id)}`,
  prayersSet: "/prayers/set",
  prayersDone: "/prayers/done",
  prayerEdit: (id?: string) => `/prayers/edit${q({ id })}`,
  prayerMode: (opts: { at?: number; quiet?: boolean } = {}) =>
    `/prayers/mode${q({ at: opts.at, quiet: opts.quiet })}`,
  prayersAnswered: "/prayers/answered",
  history: "/history",
  // Our story is the history feed under its newer name; the URL stays so old links work.
  story: "/history",
  storyPrayer: "/history?filter=prayer",
  /** Our year: one calendar year, played as a story. */
  year: (year: number) => `/history/year${q({ y: year })}`,
  /** A letter each for the new year, sealed until 1 January. */
  newYear: "/history/new-year",
  newYearLetter: "/history/new-year/letter",
  /** Our Season: one year's theme, and the archive of them all. */
  theme: (year: number) => `/history/season${q({ y: year })}`,
  themes: "/history/season/archive",
  historyWeek: (id: string) => `/history/${seg(id)}`,

  // Together
  together: "/together",
  calendar: "/together/calendar",
  events: "/together/events",
  event: (id: string) => `/together/events/${seg(id)}`,
  // `on` prefills the date, so adding from a tapped calendar day lands on that day.
  eventNew: (opts: { edit?: string; on?: string } = {}) =>
    `/together/events/new${q({ edit: opts.edit, on: opts.on })}`,
  goals: "/together/goals",
  goal: (id: string) => `/together/goals/${seg(id)}`,
  goalNew: "/together/goals/new",
  journal: "/together/journal",
  appreciation: "/together/appreciation",
  memories: "/together/memories",
  milestones: "/together/milestones",
  // The anniversary's own page; `preview` shows the day itself ahead of time.
  ourDay: (opts: { preview?: boolean } = {}) => `/together/our-day${q({ preview: opts.preview })}`,
  ourDayLetter: "/together/our-day/letter",
  // A birthday's own page; `preview` shows the writer what the birthday person will see,
  // on the day or (`"week"`) in the days before.
  birthday: (opts: { preview?: boolean | "week" } = {}) =>
    `/together/birthday${q({ preview: opts.preview })}`,
  birthdayLetter: "/together/birthday/letter",
  // One gone by, to open again; `given` is the partner's, as I gave it.
  birthdayKept: (opts: { on: string; given?: boolean }) =>
    `/together/birthday/kept${q({ on: opts.on, given: opts.given })}`,
  // The writer's notes, moments and reasons for the partner's birthday week.
  birthdayPlan: "/together/birthday/plan",
  questions: "/together/questions",
  // Today's answers, once both are in: the reveal has a screen of its own.
  questionToday: "/together/questions/today",
  challenges: "/together/challenges",
  challengeNew: "/together/challenges/new",
  challenge: (id: string) => `/together/challenges/${seg(id)}`,
  challengeEdit: (id: string) => `/together/challenges/${seg(id)}/edit`,

  // Settings
  settings: "/settings",
  settingsProfile: "/settings/profile",
  settingsCouple: "/settings/couple",
  settingsPastSpace: "/settings/past-space",
  settingsNotifications: "/settings/notifications",
  settingsDevices: "/settings/devices",
} as const;

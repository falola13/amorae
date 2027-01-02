// Mirrors the Go API's JSON contract (snake_case, docs/API.md). Auth/users/couples
// exist in Go; the rest is a planned contract the screens were built against.

/** A birthday. Month and day are always known; the year is optional. */
export interface Birthday {
  month: number; // 1-12
  day: number; // 1-31
  year: number | null;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  timezone: string;
  birthday: Birthday | null;
  /** Signed, unguessable, generated per request. Null when there is none. */
  photo_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthResult {
  token: string;
  expires_at: string;
  user: User;
}

export interface Partner {
  id: string;
  display_name: string;
  /** How they label themselves in the couple ("Husband"), not a permission. */
  role: string;
  /** Signed, unguessable, generated per request. Null when there is none. */
  photo_url: string | null;
  /** As on me; null when they haven't saved one. Older servers leave it out. */
  birthday?: Birthday | null;
}

export interface Couple {
  id: string;
  name: string;
  /** When the prayer week turns over — not me.timezone, which is for reminders (DEC-27). */
  timezone: string;
  /** role is your own label in the couple, like the partner's. */
  me: User & { role: string };
  partner: Partner | null;
  invite_code: string;
  started_on?: string;
  /** couple is true whenever this object exists; install and notifications are per person. */
  onboarding: { couple: boolean; install: boolean; notifications: boolean };
}

/** A couple someone used to be in — read-only for 30 days after ending, then deleted. */
export interface EndedCouple {
  id: string;
  name: string;
  people: Partner[];
  started_on?: string;
  dissolved_at: string;
  read_only_until: string;
}

export interface PrayerPoint {
  id: string;
  title: string;
  text: string;
  scripture?: string;
  verse?: string;
  position: number;
  /** Weekdays this is prayed, 0 (Sun) to 6 (Sat). Empty means every day. */
  weekdays: number[];
  /** When this was marked answered. Absent until it is, which is what the
   *  answered treatment keys off — there is no boolean. */
  answered_at?: string;
  /** The day it was, in the couple's timezone — the one to show. `answered_at`
   *  is the instant, for ordering; the two can fall on different dates. */
  answered_on?: string;
  /** Who noticed. Answering is for the couple, but it is worth knowing. */
  answered_by?: string;
  /** A line about what happened. Optional even once answered. */
  answer_note?: string;
}

/** A prayer the app drafted for this couple. Not yet a point: ticking adds it to the week. */
export interface PrayerIdea {
  title: string;
  text: string;
  /** "" or one Bible reference. Never the verse words. */
  scripture: string;
}

/** An answered prayer, carrying enough of its week to be placed in time. */
export interface AnsweredPrayer extends PrayerPoint {
  week_id: string;
  week_start: string;
}

export type WeekStatus = "draft" | "published" | "waiting";

/** One day of the week, Sunday first. */
export interface PrayerDay {
  date: string; // ISO date
  /** Point ids scheduled for this day. */
  points: string[];
  /** Point ids I prayed this day. */
  mine: string[];
  /** Point ids my partner prayed this day. */
  partner: string[];
}

export interface PrayerRequest {
  text: string;
  asked_on: string;
  /** When the request was first written (RFC 3339). */
  asked_at: string;
  /** When the other one prayed for it; null means not yet. */
  prayed_at: string | null;
}

export interface TodayRequests {
  mine: PrayerRequest | null;
  theirs: PrayerRequest | null;
}

/** How close a guess came. Words rather than a score, on purpose. */
export type QuestionVerdict = "spot_on" | "close" | "wide";

/** One person's answer to a day's question, and the guess they wrote beside it. */
export interface QuestionAnswer {
  text: string;
  updated_at: string;
  /** What this person thought the other would say. "" when they didn't play. */
  guess: string;
  /** "" until someone asks for a reading, and whenever there is no judge. */
  verdict: QuestionVerdict | "";
  note: string;
}

/**
 * A day's question as I may see it (GET /v1/questions/today). `theirs` is
 * null until I have answered that day, however long ago: the server keeps it
 * sealed, and `theirs_answered` only says that they did.
 */
export interface QuestionEntry {
  asked_on: string;
  question: string;
  mine: QuestionAnswer | null;
  theirs: QuestionAnswer | null;
  theirs_answered: boolean;
  /** Today only: the last time this same question was asked and you both answered. */
  previous?: QuestionPrevious;
  /** A guess may still be written: their answer hasn't opened to me yet. */
  can_guess: boolean;
  /** Both answers are open, a guess is unread, and there is a judge to read it. */
  can_judge: boolean;
  /** It could be read, once you have both agreed to your words being sent. */
  judge_needs_yes: boolean;
}

export interface QuestionPrevious {
  asked_on: string;
  mine: QuestionAnswer | null;
  theirs: QuestionAnswer | null;
}

export interface QuestionPage {
  items: QuestionEntry[];
  /** Pass as `before` for the next page; null on the last one. */
  next: string | null;
}

export interface PrayerWeek {
  id: string;
  week_start: string; // ISO date, a Sunday
  week_end: string;
  /** Whose turn it is to write this week — either of you can still edit or publish it. */
  setter_id: string;
  status: WeekStatus;
  points: PrayerPoint[];
  /** Current week: point ids prayed TODAY, by me/partner. Past weeks: ids prayed on at least one day. */
  my_completed: string[];
  partner_completed: string[];
  /** Couple-local date (YYYY-MM-DD). Present only for the current week. */
  today?: string;
  /** Sun..Sat for this week. */
  days: PrayerDay[];
  reflection?: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Event {
  id: string;
  title: string;
  date: string;
  start_time?: string;
  end_time?: string;
  location?: string;
  /** 0..3 phrases from REMINDER_OPTIONS, or "at HH:MM" (a set time on the day). */
  reminders: string[];
  notes?: string;
  checklist: ChecklistItem[];
  done: boolean;
  /** Marked as not having happened. Never true together with `done`. */
  didnt_happen: boolean;
  /** "together" (both of you) or "mine" (just one of you). */
  kind: "together" | "mine";
  /** Who made it. Absent (null) on events from before this was recorded. */
  created_by: string | null;
}

export interface GoalProgress {
  id: string;
  user_id: string;
  amount: number;
  date: string;
}

export interface Goal {
  id: string;
  title: string;
  why?: string;
  target: number;
  unit: "naira" | "count";
  unit_label?: string;
  progress: GoalProgress[];
  start_date: string;
  end_date: string;
  done: boolean;
}

/** One day of a challenge. `done`/`skipped`/`note` are yours; partner_* sit
 *  alongside, and neither side can change the other's (DEC-30). */
export interface ChallengeDay {
  n: number;
  text: string;
  /** Couple-local date this day opens (YYYY-MM-DD). */
  date: string;
  /** Whether the day has arrived — a future day is locked. */
  open: boolean;
  done: boolean;
  skipped?: boolean;
  partner_done?: boolean;
  partner_skipped?: boolean;
  /** A line about what you did; empty when there isn't one. */
  note?: string;
  partner_note?: string;
  /** The number you recorded for a count or log day; null until you do. */
  value?: number | null;
  partner_value?: number | null;
}

/** What a day's PATCH can change. */
export interface ChallengeDayPatch {
  done?: boolean;
  skipped?: boolean;
  note?: string;
  /** For count and log days: the number for the day (0 up to ten million). */
  value?: number;
}

/** "proposed" waits on the partner who did not propose it; "declined" was turned down. */
export type ChallengeStatus = "active" | "finished" | "ended" | "proposed" | "declined";

/** How a day is recorded: ticked, a number that must reach a target, or a number to keep. */
export type ChallengeMeasure = "check" | "count" | "log";

export type IdeaCategory =
  | "prayer"
  | "faith"
  | "connection"
  | "health"
  | "fitness"
  | "food"
  | "money"
  | "home"
  | "learning"
  | "rest"
  | "fun"
  | "kindness"
  | "other";

/** Who a challenge is for: both of you, or only the person who made it. */
export type ChallengeKind = "together" | "mine";

export interface Challenge {
  id: string;
  template: string;
  title: string;
  status: ChallengeStatus;
  started_on: string;
  ended_at: string | null;
  /** The day number that is "today" for both of you (may run past the last day once it is over). */
  today_n: number;
  created_by: string | null;
  /** Both of you, or just the creator. Only the creator marks, edits, ends or reflects on a "mine" one. */
  kind: ChallengeKind;
  /** Days until it starts; 0 once it has begun. `today_n` is 0 before the start and no day is open. */
  starts_in: number;
  /** Whether you may change it: the plan, the title, the start and who is taking part. */
  can_edit: boolean;
  /** Came from an idea the app suggested. */
  ai?: boolean;
  category?: IdeaCategory;
  measure?: ChallengeMeasure;
  /** "" for a tick-off challenge; "glasses", "kg", "pages" for a counted one. */
  unit?: string;
  /** The number a count day must reach. */
  daily_target?: number | null;
  days: ChallengeDay[];
  /** Your "looking back" note, once it is over. */
  reflection?: string;
  partner_reflection?: string;
}

/** An idea the app made up for the two of you, waiting to be tried. */
export interface ChallengeSuggestion {
  id: string;
  title: string;
  /** One warm line on why it fits you. */
  why: string;
  category: IdeaCategory;
  kind: ChallengeKind;
  days: number;
  measure: ChallengeMeasure;
  unit: string;
  daily_target: number | null;
  /** One line (the same every day) or exactly `days` lines. */
  prompts: string[];
  created_at: string;
  expires_at: string;
  tweaks_left: number;
}

/** What accepting an idea can change on the way. Anything left out stays as suggested. */
export interface AcceptSuggestionInput {
  title?: string;
  days?: number;
  unit?: string;
  daily_target?: number;
  kind?: ChallengeKind;
  /** YYYY-MM-DD. */
  started_on?: string;
  prompts?: string[];
}

export type ChallengeCategory = "connection" | "faith" | "service" | "season";

/** One of the curated challenges a couple can start. */
export interface ChallengeTemplate {
  key: string;
  title: string;
  blurb: string;
  days: number;
  category: ChallengeCategory;
  /** Set for ones that belong to a time of year; empty otherwise. */
  season: "" | "advent" | "lent";
}

/** One earlier challenge in the list of past ones. */
export interface ChallengePast {
  id: string;
  title: string;
  template: string;
  status: "finished" | "ended";
  kind: ChallengeKind;
  created_by: string | null;
  started_on: string;
  ended_at: string | null;
  days: number;
  my_done: number;
  partner_done: number;
}

/** What starting a challenge takes: a curated one by key, or your own. */
export type StartChallengeInput = (
  { template: string } | { custom: { title: string; prompts: string[] } } | { again: string }
) & {
  /** Default together. */
  kind?: ChallengeKind;
  /** YYYY-MM-DD, today to 60 days out. Default today. */
  started_on?: string;
};

/** What editing a challenge can change: the name, the start (before it begins) and who is in it. */
export interface ChallengePatch {
  title?: string;
  started_on?: string;
  kind?: ChallengeKind;
}

export type JournalTag = "Gratitude" | "Reflection" | "Memory" | "Appreciation" | "Plans";

export interface JournalEntry {
  id: string;
  author_id: string;
  date: string;
  tag: JournalTag;
  text: string;
}

export interface Appreciation {
  id: string;
  from_id: string;
  date: string;
  text: string;
}

export interface Memory {
  id: string;
  title: string;
  date: string;
  location?: string;
  note?: string;
  has_photo: boolean;
  /** Signed, unguessable, generated per request. Absent when there is none. */
  photo_url?: string;
}

/** Permission to upload one file, to one name the server chose. */
export interface PhotoTicket {
  upload_url: string;
  /** Send exactly these, plus the file. Rebuilding the list breaks the signature. */
  fields: Record<string, string>;
}

export interface Milestone {
  id: string;
  title: string;
  date: string;
  sub?: string;
  reminder?: boolean;
  /** Set by the server for one it derived itself — the couple's anniversary or a
   *  profile's birthday. Absent (not undefined-checked; just not there) on one a
   *  person added by hand. Optional here only so a hand-added milestone can be
   *  built without it; the API always sends it back. */
  source?: null | "anniversary" | "birthday";
  /** False only for a birthday with no year on file — its `date` then carries
   *  2000 as a placeholder, which is never shown (see milestones.ts's yearsBy). */
  year_known?: boolean;
  /** The user id this is about. Only present on a birthday-sourced milestone;
   *  tells "From your profile" apart from "From {partner}'s profile". */
  about?: string;
}

export interface NotificationPrefs {
  new_week: boolean;
  prayer_reminder: boolean;
  reminder_time: string;
  event_reminders: boolean;
  /** A day or two after, ask how it went. */
  event_followups: boolean;
  /** When your partner adds a together event. */
  partner_events: boolean;
  /** Whether the partner's "thinking of you" nudge may reach you. */
  nudges: boolean;
  /** One of REMINDER_OPTIONS' values (features/together/events.ts); "" is None. */
  default_event_reminder: string;
  important_dates: boolean;
  appreciation: boolean;
  journal: boolean;
  goals: boolean;
  challenges: boolean;
  /** When your partner starts a challenge. */
  partner_challenges: boolean;
  /** Ideas for a challenge the app thinks would suit you two, as a card and a gentle ping. */
  challenge_ideas: boolean;
  /** When your partner asks for prayer, or prays for what you asked. */
  prayer_requests: boolean;
  /** When your partner answers today's question. */
  daily_question: boolean;
  prayer_answered: boolean;
  /** When the second of you finishes something you are both doing. */
  together: boolean;
  /** A moment kept on this day in an earlier year. */
  memories: boolean;
  /** Halfway and done — not every contribution, which is `goals`. */
  goal_milestones: boolean;
  /** HH:MM in your own zone; both empty means no quiet hours. */
  quiet_from: string;
  quiet_to: string;
  /** Most notifications in one day. 0 means no limit. */
  daily_cap: number;
  /** The largest cap the API will accept; read-only. */
  max_daily_cap: number;
}

/** Every kind of notification the API can put in the inbox. */
export type NotificationKind =
  | "new_week"
  | "week_published"
  | "prayer_reminder"
  | "event_reminder"
  | "event_added"
  | "event_over"
  | "important_date"
  | "appreciation"
  | "journal"
  | "goal"
  | "goal_milestone"
  | "goal_milestones"
  | "goal_crossing"
  | "challenge"
  | "challenge_started"
  | "challenge_idea"
  | "challenge_proposed"
  | "challenge_accepted"
  | "challenge_declined"
  | "prayer_answered"
  | "both_prayed"
  | "both_marked"
  | "memory_on_this_day"
  | "nudge"
  | "letter"
  | "prayer_request"
  | "prayed_for_you"
  | "question_answered"
  | "birthday_today"
  | "birthday_letter_reminder"
  | "birthday_surprise";

/** One row of the notifications inbox (GET /v1/notifications/inbox). Newest first,
 *  at most 30 — the server keeps only that many. */
export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** Where tapping it goes, an in-app path. */
  path: string;
  created_at: string;
  read: boolean;
}

export interface NotificationsInbox {
  items: NotificationItem[];
  unread: number;
}

/** One row of "where you're signed in" (GET /v1/sessions), for your own account. */
export interface SessionInfo {
  /** The session making this request. */
  current: boolean;
  /** A coarse label the API builds from the user agent, e.g. "Safari on iPhone". */
  device: string;
  created_at: string;
  /** Absent until the session is used again after sign-in. */
  last_used_at?: string;
  expires_at: string;
}

export type TimelineFilter =
  "all" | "prayer" | "memories" | "journal" | "notes" | "questions" | "plans";

/** One month that has entries (GET /v1/timeline/months), newest first. */
export interface TimelineMonth {
  /** YYYY-MM, in the couple's own timezone. */
  month: string;
  count: number;
}

export type TimelineItemType =
  | "prayer_week"
  | "prayer_answered"
  | "memory"
  | "event"
  | "goal"
  | "journal"
  | "appreciation"
  | "challenge"
  | "question"
  // Never sent by the API: Our story adds a marker for each anniversary
  // from the couple's start date, so the day is easy to find.
  | "anniversary";

/** One row of "Our story" (GET /v1/timeline), newest first. */
export interface TimelineItem {
  id: string;
  type: TimelineItemType;
  /** The instant, for ordering. */
  at: string;
  /** Couple-local date (YYYY-MM-DD), for month grouping and the day shown. */
  date: string;
  title: string;
  /** One line, shown under the title. */
  sub: string;
  /** Where tapping the row goes, an in-app path. */
  path: string;
  /** A memory's photo, when it has one. */
  photo_url?: string;
  /** Who did this, when it's known — used to show their avatar. */
  actor_id?: string;
}

export interface TimelinePage {
  items: TimelineItem[];
  /** The cursor for the next page, or null when this was the last one. */
  next: string | null;
}

/** One person's letter for one anniversary (GET /v1/anniversary). */
export interface AnniversaryLetter {
  id: string;
  author_id: string;
  /** The anniversary it is for, YYYY-MM-DD. */
  opens_on: string;
  text: string;
  updated_at: string;
}

/** What the two of them did in the year an anniversary closes, [from, to). */
export interface AnniversaryYear {
  from: string;
  to: string;
  /** Each time either of them marked a prayer prayed. */
  prayed: number;
  answered: number;
  prayer_weeks: number;
  memories: number;
  /** Plans that happened. */
  events: number;
  challenges: number;
  notes: number;
  journal: number;
}

/** The next anniversary (or today's), as the signed-in person sees it.
 *  A 404 means there is none yet: no start date, or less than a year in. */
export interface Anniversary {
  on: string;
  years: number;
  /** 0 on the day itself. */
  days_until: number;
  /** Whether a letter can be written or changed now. */
  writable: boolean;
  writable_from: string;
  mine: AnniversaryLetter | null;
  /** Only once it is open; the server never sends it before the day. */
  theirs: AnniversaryLetter | null;
  /** Their letter exists but is still sealed. */
  theirs_sealed: boolean;
  /** Letters from anniversaries gone by, both of theirs, newest first. */
  past: AnniversaryLetter[];
  year: AnniversaryYear;
}

/** The new year letters are being written for, or that has just begun. */
export interface NewYearSeason {
  year: number;
  /** 1 January of it, YYYY-MM-DD: the day the letters open. */
  opens_on: string;
  /** The last day a letter can be written or changed, YYYY-MM-DD. */
  until: string;
  /** 0 once the letters are open. */
  days_until: number;
}

/** New Year letters as one person sees them (GET /v1/new-year). */
export interface NewYear {
  /** null outside the days letters are written in (26 December to 14 January). */
  season: NewYearSeason | null;
  mine: AnniversaryLetter | null;
  /** Only once it is open; the server never sends it before 1 January. */
  theirs: AnniversaryLetter | null;
  /** Their letter exists but is still sealed. */
  theirs_sealed: boolean;
  /** Letters from new years gone by, both of theirs, newest first. */
  past: AnniversaryLetter[];
}

/** A birthday letter (GET /v1/birthday): one person's, to the other, for one birthday. */
export interface BirthdayLetter {
  id: string;
  author_id: string;
  recipient_id: string;
  /** The birthday it opens on, YYYY-MM-DD. */
  opens_on: string;
  text: string;
  updated_at: string;
}

/** One person's next birthday (or today's), as the signed-in person sees it. */
export interface BirthdayDay {
  person_id: string;
  first_name: string;
  /** Today when it is the day, else the next occurrence. */
  on: string;
  /** 0 on the day itself. */
  days_until: number;
  /** The age they turn on `on`; null when the year they were born isn't saved. */
  turning: number | null;
  /** The partner's day only: whether a letter can be written now. Always false on mine. */
  writable: boolean;
  writable_from: string;
  /** Partner's day: the letter I wrote for `on`. Mine: theirs to me, only once it has opened. */
  letter: BirthdayLetter | null;
  /** Mine: they have written one that isn't open yet. Never shown before the day. */
  letter_sealed: boolean;
  /** Letters to this person from earlier birthdays, newest first. */
  past: BirthdayLetter[];
  /** Only on the day: the year since the last birthday. Same counts as the anniversary's. */
  year: AnniversaryYear | null;
}

export interface Birthdays {
  /** Null when I have no birthday saved. */
  mine: BirthdayDay | null;
  /** Null without a partner, or when they have no birthday saved. */
  partner: BirthdayDay | null;
}

/**
 * The birthday week's surprises (GET /v1/birthday/surprises), planned by the
 * partner who isn't having the birthday:
 *   note    one a morning, birthday-7 .. birthday-1, opens 07:00
 *   moment  on the day, at a time the writer picks
 *   reason  "a reason I love you", all open at midnight on the day
 * The server keeps every seal: the birthday person is sent nothing sealed but
 * an id, a kind and a time, and only of the next note or today's moments.
 */
export type SurpriseKind = "note" | "moment" | "reason";

export interface SurpriseItem {
  id: string;
  kind: SurpriseKind;
  /** The birthday it belongs to, YYYY-MM-DD. */
  birthday: string;
  /** When it opens, an RFC 3339 instant (couple-local 07:00 for a note). */
  opens_at: string;
  text: string;
  /** When the birthday person first read it; null until then. */
  opened_at: string | null;
  updated_at: string;
}

/** A surprise not open yet, as the birthday person may know of it: never its words. */
export interface SealedSurprise {
  id: string;
  kind: SurpriseKind;
  opens_at: string;
}

/** A photograph of the two of them for the opening. */
export interface BirthdayPhoto {
  id: string;
  /** Signed, unguessable, generated per request. */
  url: string;
  /** A few words under it. Most have none. */
  caption?: string;
  /** The one the opening ends on; it comes last in the list. */
  closing?: boolean;
}

/** The birthday person's own wish: only they are ever sent it. */
export interface BirthdayWish {
  /** The birthday it was made on, YYYY-MM-DD. */
  birthday: string;
  /** Empty when it was made and not written down. */
  text: string;
  made_at: string;
}

/** The writer's side: the partner's next birthday, within the planning window or on the day. */
export interface SurprisePlan {
  birthday: string;
  first_name: string;
  turning: number | null;
  /** Whether anything new can be added now. */
  writable: boolean;
  /** The mornings still free for a new note, YYYY-MM-DD. */
  note_dates: string[];
  notes: SurpriseItem[];
  moments: SurpriseItem[];
  reasons: SurpriseItem[];
  /** For the opening, in the order they play. Absent from an API older than this app. */
  photos?: BirthdayPhoto[];
}

/** The birthday person's side: only what has opened, and the next few seals. */
export interface SurprisesReceived {
  birthday: string;
  days_until: number;
  /** Notes, then moments, then reasons; each by opens_at. */
  opened: SurpriseItem[];
  /** The next note (once one has opened) and, on the day, the moments still sealed. */
  upcoming: SealedSurprise[];
  /** On the day only, like the wishes. All absent from an API older than this app. */
  photos?: BirthdayPhoto[];
  /** This birthday's wish, once the candle is out. */
  wish?: BirthdayWish | null;
  /** The last one that was written down, to read again. */
  last_wish?: BirthdayWish | null;
}

export interface BirthdaySurprises {
  for_partner: SurprisePlan | null;
  for_me: SurprisesReceived | null;
}

/** A birthday gone by, everything it held still together (GET /v1/birthday/kept). */
export interface KeptBirthday {
  /** YYYY-MM-DD. */
  birthday: string;
  /** The age reached; null when the year they were born isn't saved. */
  turning: number | null;
  letter: BirthdayLetter | null;
  /** Notes, then moments, then reasons, each in the order they opened. */
  opened: SurpriseItem[];
  photos: BirthdayPhoto[];
  /** Mine only: a wish was written down. Its words wait for the next birthday. */
  wished: boolean;
}

/** Newest first. `partner` holds only what I gave them. */
export interface KeptBirthdays {
  mine: KeptBirthday[];
  partner: KeptBirthday[];
}

export interface SurpriseInput {
  kind: SurpriseKind;
  /** A note's morning, YYYY-MM-DD. */
  on?: string;
  /** A moment's time on the day, HH:MM. */
  at?: string;
  text: string;
}

/* ---------- Our year ---------- */

/** One calendar year that has a book to open. */
export interface YearSummary {
  year: number;
  /** False while the year is still being written. */
  over: boolean;
}

export interface YearCounts {
  /** Prayer points marked prayed, by either of them. */
  prayed: number;
  prayer_weeks: number;
  answered: number;
  /** "Pray for me today" requests the other one prayed for. */
  requests: number;
  /** Daily questions both answered. */
  questions: number;
  /** Guesses at the other's answer judged spot on. */
  spot_on: number;
  memories: number;
  plans: number;
  challenges: number;
  notes: number;
  journal: number;
  goals: number;
  /** Calendar days with anything on them. */
  days: number;
}

/** `month` is "YYYY-MM"; `days` how many of its days had something on them. */
export interface YearMonth {
  month: string;
  days: number;
}

export interface YearFirst {
  type: "question" | "prayer" | "memory" | "plan" | "note" | "journal";
  title: string;
  date: string;
}

export interface YearQuestion {
  asked_on: string;
  question: string;
  answers: { author_id: string; text: string }[];
}

export interface YearAnswered {
  id: string;
  title: string;
  note?: string;
  on: string;
}

export interface YearNote {
  id: string;
  from_id: string;
  date: string;
  text: string;
}

export interface YearEntry {
  id: string;
  author_id: string;
  date: string;
  tag: JournalTag;
  text: string;
}

export interface YearPhoto {
  id: string;
  title: string;
  date: string;
  /** Signed, unguessable, generated per request. */
  url: string;
}

/**
 * One year of the two of them, the same for both. Every line in it is one
 * they wrote: the server only counts, and chooses which lines to show.
 */
export interface YearBook {
  year: number;
  /** Every year with a book, newest first. */
  years: number[];
  from: string;
  to: string;
  over: boolean;
  counts: YearCounts;
  busiest: YearMonth | null;
  /** Every month with a day in it, the fullest first. */
  months: YearMonth[];
  first: YearFirst | null;
  questions: YearQuestion[];
  answered: YearAnswered[];
  notes: YearNote[];
  journal: YearEntry[];
  photos: YearPhoto[];
}

/** A theme for one year (Our Season). The same for every couple. */
export interface ThemeCore {
  year: number;
  title: string;
  /** Whether it is the year the couple is in. */
  active: boolean;
  scripture: { reference: string; version: string; text: string };
  artwork: {
    /** The artwork whole, as supplied. */
    url: string;
    alt: string;
    width: number;
    height: number;
    /** A detail of it without words, for the small card. Absent: show the whole. */
    card_url?: string;
  };
}

/** GET /v1/themes: every year so far, newest first. */
export interface ThemeSummary extends ThemeCore {
  /** The last thing the partner shared, for the active year only. */
  latest: { kind: ThemeEntry["kind"]; date: string } | null;
}

export interface ThemeLine {
  id: string;
  kind: "declaration" | "prayer";
  title?: string;
  text: string;
  reference?: string;
  /** Written by one of the two, so either may change it. The theme's own are fixed. */
  ours: boolean;
}

export interface ThemeEntry {
  id: string;
  author_id: string;
  kind: "reflection" | "answered" | "testimony";
  /** Only ever true on the reader's own: the server sends nobody else's. */
  private: boolean;
  /** The prayer point this answers, when it answers one. */
  line_id: string | null;
  text: string;
  /** The couple's own day it was written, YYYY-MM-DD. */
  date: string;
}

export interface ThemeEntryInput {
  kind: ThemeEntry["kind"];
  text: string;
  private: boolean;
  line_id: string | null;
}

/** GET /v1/themes/:year: one year, as the reader sees it. */
export interface Theme extends ThemeCore {
  lines: ThemeLine[];
  entries: ThemeEntry[];
}

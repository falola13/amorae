import { z } from "zod";

// Shared by React Hook Form (client validation) and Server Actions (re-parsed
// there, so a tampered form still meets the same rules).
export const emailSchema = z
  .string()
  .trim()
  .min(1, "Add your email.")
  .email("That doesn’t look like an email. Check for a typo.");
// Matches the Go API's rule (auth.passwordProblem): min counted with
// Array.from (code points, so an emoji is 1, not .min()'s UTF-16 units); max
// in bytes, since bcrypt silently truncates past 72.
const MIN_PASSWORD_CHARS = 10;
const MAX_PASSWORD_BYTES = 72;
export const passwordSchema = z
  .string()
  .refine(
    (s) => Array.from(s).length >= MIN_PASSWORD_CHARS,
    `Make it at least ${MIN_PASSWORD_CHARS} characters.`,
  )
  .refine(
    (s) => new TextEncoder().encode(s).length <= MAX_PASSWORD_BYTES,
    "That’s a little long. Try a shorter password.",
  );

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});
export const registerSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, "Tell us what your partner should call you.")
    .max(50, "Keep it under 50 characters."),
  email: emailSchema,
  password: passwordSchema,
  // FR-AUTH-010/011. faith_consent is separate and optional (FR-AUTH-012).
  age_confirmed: z.boolean().refine((v) => v, "You need to be 18 or older to use Amorae."),
  accepted_terms: z
    .boolean()
    .refine((v) => v, "Agree to the Terms and Privacy Policy to continue."),
  faith_consent: z.boolean(),
});
export const forgotSchema = z.object({ email: emailSchema });
export type ForgotInput = z.infer<typeof forgotSchema>;
export const resetSchema = z.object({ new_password: passwordSchema });
export type ResetInput = z.infer<typeof resetSchema>;
export const joinSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/i, "Codes look like XXX-XXX."),
});
// A birthday without a year lives on 2000-MM-DD (a leap year, so the 29th of
// February stays choosable) — see Milestone.year_known in lib/api/types.ts.
const isLeapYear = (y: number) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
export const maxDayInMonth = (month: number, year: number | null) => {
  if (month === 2) return !year || isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
};
// The day options offered are already narrowed to the chosen month/year; this
// refine is a backstop against a stale or hand-built value.
export const birthdaySchema = z
  .object({
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    year: z
      .number()
      .int()
      .min(1900)
      .max(new Date().getFullYear(), "That can’t be right.")
      .nullable(),
  })
  .refine((b) => b.day <= maxDayInMonth(b.month, b.year), {
    message: "That date doesn’t exist.",
    path: ["day"],
  });
export type BirthdayInput = z.infer<typeof birthdaySchema>;

// Email isn't in the profile form: changing it needs the current password (changeEmailSchema).
export const profileSchema = z.object({
  display_name: registerSchema.shape.display_name,
  timezone: z.string().min(1),
  birthday: birthdaySchema.nullable(),
});
export const changeEmailSchema = z.object({
  email: emailSchema,
  current_password: z.string().min(1, "Enter your current password."),
});
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;
export const changePasswordSchema = z.object({
  current_password: z.string().min(1, "Enter your current password."),
  new_password: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// Matches the Go API's rule (auth.isDeleteConfirmation): case/spaces don't matter.
export const DELETE_CONFIRMATION = "delete";
export const isDeleteConfirmation = (s: string) => s.trim().toLowerCase() === DELETE_CONFIRMATION;
export const deleteAccountSchema = z.object({
  confirm: z.string().refine(isDeleteConfirmation, `Type “${DELETE_CONFIRMATION}” to confirm.`),
  current_password: z.string().min(1, "Enter your current password."),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

// The role rule matches couples.ValidateRole in Go: 1–32 characters.
export const coupleSchema = z.object({
  name: z.string().trim().min(1, "Give your space a name.").max(60, "Keep it under 60 characters."),
  relationship_start_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Pick a date.")
    .optional(),
  role: z.string().trim().max(32, "Keep it under 32 characters.").optional(),
  timezone: z.string().optional(),
});
export type CoupleInput = z.infer<typeof coupleSchema>;

export const prayerPointSchema = z.object({
  title: z.string().trim().min(1, "Give this prayer a title.").max(80, "Keep the title short."),
  text: z.string().trim().max(1000, "Keep it under 1000 characters."),
  scripture: z.string().trim().max(60).optional(),
  // Empty (or omitted) means every day.
  weekdays: z.array(z.number().int().min(0).max(6)).optional(),
});

/** One of the reminder phrases, or "at HH:MM" (24h) for a set time on the day. */
const REMINDER_PHRASES = [
  "at the time",
  "10 minutes before",
  "30 minutes before",
  "1 hour before",
  "2 hours before",
  "the morning of",
  "1 day before",
];
const isReminder = (r: string) =>
  REMINDER_PHRASES.includes(r) || /^at ([01]\d|2[0-3]):[0-5]\d$/.test(r);

export const eventSchema = z.object({
  title: z.string().trim().min(1, "What would you like to do together?").max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  location: z.string().trim().max(120).optional(),
  // Absent leaves them alone; [] clears them.
  reminders: z
    .array(z.string().trim().max(40))
    .max(3, "Three reminders at most.")
    .refine((rs) => rs.every(isReminder), "Pick a valid reminder.")
    .optional(),
  notes: z.string().trim().max(1000).optional(),
  // Sent whole: an item left out is an item removed.
  checklist: z.array(z.string()).max(20).optional(),
  // Omitted on a PATCH from someone who isn't the creator — the API keeps it as is.
  kind: z.enum(["together", "mine"]).optional(),
});

export const goalSchema = z.object({
  title: z.string().trim().min(1, "What would you like to build together?").max(80),
  why: z.string().trim().max(200).optional(),
  target: z.number().positive("Set a target above zero."),
  unit: z.enum(["naira", "count"]),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const journalSchema = z.object({
  tag: z.enum(["Gratitude", "Reflection", "Memory", "Appreciation", "Plans"]),
  text: z.string().trim().min(1, "Write a line first.").max(2000),
});
export const appreciationSchema = z.object({
  text: z.string().trim().min(1, "Write a line first.").max(500),
});
export const memorySchema = z.object({
  title: z.string().trim().min(1, "Say what happened first.").max(80),
  location: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});
export const milestoneSchema = z.object({
  title: z.string().trim().min(1, "Give this date a name.").max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  sub: z.string().trim().max(80).optional(),
});
export const progressSchema = z.object({
  amount: z
    .number()
    .positive("Add an amount above zero.")
    .max(1_000_000_000, "That’s too big. Check the number."),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type EventInput = z.infer<typeof eventSchema>;
export type GoalInput = z.infer<typeof goalSchema>;

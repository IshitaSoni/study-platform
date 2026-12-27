import { z } from "zod";
import { DAILY_TIME_TOO_LONG, DAILY_TIME_TOO_SHORT, MAX_DAILY_MINUTES, MIN_DAILY_MINUTES } from "./daily-time";

export const LEVELS = ["beginner", "intermediate", "advanced"] as const;

/** Longest subject, typed or taken from a playlist title. */
export const MAX_SUBJECT_LENGTH = 100;
export type PlanLevel = (typeof LEVELS)[number];

/** What the student types into the plan form. Validated on the server, whatever the browser did. */
export const planInputSchema = z.object({
  subject: z
    .string()
    // One tidy line: no newlines or runs of spaces reach a prompt or a search.
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(2, "Enter a subject, for example “Machine Learning”.")
        .max(MAX_SUBJECT_LENGTH, `Keep the subject under ${MAX_SUBJECT_LENGTH} characters.`),
    ),
  durationDays: z.coerce
    .number("Enter the number of days.")
    .int("Use a whole number of days.")
    .min(1, "Choose at least 1 day.")
    .max(365, "Choose 365 days or fewer."),
  dailyMinutes: z.coerce
    .number("Enter your study time a day.")
    .int("Use a whole number of minutes.")
    .min(MIN_DAILY_MINUTES, DAILY_TIME_TOO_SHORT)
    .max(MAX_DAILY_MINUTES, DAILY_TIME_TOO_LONG),
  level: z.enum(LEVELS, "Choose a level."),
});

export type PlanInput = z.infer<typeof planInputSchema>;

import { z } from "zod";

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
    .number("Enter your daily study time in minutes.")
    .int("Use a whole number of minutes.")
    .min(10, "Choose at least 10 minutes a day.")
    .max(600, "Choose 600 minutes a day or fewer."),
  level: z.enum(LEVELS, "Choose a level."),
});

export type PlanInput = z.infer<typeof planInputSchema>;

/**
 * Pure quiz rules: which quiz a student gets, and the words for the weekly allowance.
 * The limits themselves are enforced in the database (unlock_quiz, quiz_allowance).
 */

/** Variant 0 is the section-end quiz; 1 to 9 are extra quizzes on the same section. */
export const SECTION_VARIANT = 0;
export const MAX_VARIANT = 9;

export type VariantChoice =
  | { kind: "existing"; variant: number }
  | { kind: "generate"; variant: number }
  | { kind: "none" };

/**
 * The extra quiz to give a student: the lowest live extra variant they have not opened (shared
 * with other students, no AI needed), else the lowest variant that does not exist yet (to be
 * written). "none" when all 9 exist and the student has opened every one.
 */
export function nextExtraVariant(live: Iterable<number>, opened: Iterable<number>): VariantChoice {
  const liveSet = new Set(live);
  const openedSet = new Set(opened);
  for (let v = 1; v <= MAX_VARIANT; v++) {
    if (liveSet.has(v) && !openedSet.has(v)) return { kind: "existing", variant: v };
  }
  for (let v = 1; v <= MAX_VARIANT; v++) {
    if (!liveSet.has(v)) return { kind: "generate", variant: v };
  }
  return { kind: "none" };
}

const WEEKDAY_DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "2 of 3 quizzes left this week" */
export function allowanceText(remaining: number, limit: number): string {
  return `${remaining} of ${limit} ${limit === 1 ? "quiz" : "quizzes"} left this week`;
}

/** "You've used this week's 3 quizzes. More on Monday 28 December." */
export function limitReachedText(limit: number, resetsOn: string): string {
  return `You’ve used this week’s ${limit} quizzes. More on ${WEEKDAY_DATE.format(new Date(`${resetsOn}T00:00:00Z`))}.`;
}

/** Shown before a new quiz is opened. */
export function confirmText(limit: number): string {
  return `This uses 1 of your ${limit} quizzes this week.`;
}

/** How many videos of a section are left before its quiz unlocks (0 = finished). */
export function videosLeft(videoIds: readonly string[], done: ReadonlySet<string>): number {
  return videoIds.filter((id) => !done.has(id)).length;
}

/** "Finish 3 more videos to unlock the quiz" */
export function lockedText(left: number): string {
  return `Finish ${left} more ${left === 1 ? "video" : "videos"} to unlock the quiz`;
}

/** The best score and number of tries, for "Best 4 of 5 · 2 tries". */
export function bestAttempt<T extends { score: number; total: number; takenAt: string }>(attempts: readonly T[]) {
  if (attempts.length === 0) return null;
  const best = [...attempts].sort((a, b) => b.score - a.score || b.takenAt.localeCompare(a.takenAt))[0];
  return { best, tries: attempts.length, text: `Best ${best.score} of ${best.total} · ${attempts.length} ${attempts.length === 1 ? "try" : "tries"}` };
}

/** 4 of 5 or better. A label only; it blocks nothing. */
export function passed(score: number, total: number): boolean {
  return total > 0 && score / total >= 0.8;
}

/** The page where a student takes a quiz. */
export const quizHref = (planId: string, sectionId: string, quizId: string) =>
  `/plans/${planId}/quizzes/${sectionId}/${quizId}`;

/** The results page of one attempt. */
export const resultsHref = (planId: string, attemptId: string) => `/plans/${planId}/quizzes/results/${attemptId}`;

import { createHash } from "node:crypto";

/**
 * The cache key of a section's quizzes: sha256 of "v1:" and the section's YouTube video ids in
 * order. Sections with the same videos share quizzes across students and plans, whatever they
 * are called. private.section_key() in the database uses the same formula; change both together.
 */
export function sectionKey(youtubeVideoIds: readonly string[]): string {
  return createHash("sha256").update(`v1:${youtubeVideoIds.join(",")}`).digest("hex");
}

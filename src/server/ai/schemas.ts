import { z } from 'zod'

/** Zod schemas for everything the LLM returns. Nothing from a model is used until it passes one of these. */

export const rankSchema = z.object({
  ranked: z.array(
    z.object({
      playlistId: z.string(),
      relevance: z.number().min(0).max(100),
      levelFit: z.enum(['too_basic', 'good', 'too_advanced']),
      reason: z.string().max(300),
    }),
  ),
})

/**
 * Sections as a name and the number of the section's first video (videos are numbered 1, 2, …
 * in playlist order). The model never copies video ids, so it cannot reorder or drop videos;
 * code turns the numbers into sections and checks them.
 */
export const sectionStartsSchema = z.object({
  sections: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        firstVideo: z.number().int().min(1),
      }),
    )
    .min(1)
    .max(8),
})

export const quizSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(5),
        options: z.array(z.string().min(1)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(1),
        videoId: z.string(),
        timestampSec: z.number().int().min(0),
      }),
    )
    .min(1),
})

export const verdictSchema = z.object({
  verdicts: z.array(
    z.object({
      index: z.number().int().min(0),
      ok: z.boolean(),
      reason: z.string().default(''),
    }),
  ),
})

import { AiProviderError, generateValidated, type AiUsage, type LlmProvider, type LlmRequest } from '../../server/ai'
import { quizPrompt, validateQuizPrompt } from '../../server/ai/prompts'
import { quizSchema, verdictSchema } from '../../server/ai/schemas'
import { applyVerdicts, filterQuestions, type DroppedQuestion, type QuizQuestion, type QuizSourceVideo } from './filter'

/** The model drafts 7; the first 5 that pass the checks and the review make the quiz. */
export const DRAFT_QUESTIONS = 7
export const QUIZ_QUESTIONS = 5
/** Our own deadline for writing a quiz, under Vercel Hobby's 300-second function limit. */
export const QUIZ_DEADLINE_MS = 240_000

/** Fewer than 5 questions survived the checks and the review; nothing is saved. */
export class TooFewQuestionsError extends Error {
  constructor(readonly kept: number) {
    super(`Only ${kept} good questions`)
    this.name = 'TooFewQuestionsError'
  }
}

export interface SectionQuizInput {
  sectionName: string
  /** The section's videos, with ids the model can echo back (YouTube ids). */
  videos: QuizSourceVideo[]
}

export interface SectionQuizResult {
  questions: QuizQuestion[]
  /** Why questions were dropped: the filter's fixed reasons, or "review" (the reviewer's words are never kept). */
  dropped: string[]
  /** Model calls made, retries included. */
  calls: number
}

export interface GenerateOptions {
  /** Stops the work at the deadline; the provider then throws a 'timeout' error. */
  signal?: AbortSignal
  onUsage?: (usage: AiUsage) => void
}

function stopIfAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) throw new AiProviderError('Quiz writing stopped at the deadline', undefined, { category: 'timeout' })
}

/**
 * Draft (7) -> deterministic filter -> review pass -> first 5 approved, in draft order.
 * Throws TooFewQuestionsError when fewer than 5 survive. Inputs are titles and descriptions only.
 */
export async function generateSectionQuiz(
  provider: LlmProvider,
  input: SectionQuizInput,
  options: GenerateOptions = {},
): Promise<SectionQuizResult> {
  let calls = 0
  const counted: LlmProvider = {
    name: provider.name,
    generate: (request: LlmRequest) => {
      calls += 1
      return provider.generate(request)
    },
  }
  const material = input.videos.map((v) => ({
    id: v.id,
    title: v.title,
    description: v.description.slice(0, 2000),
    durationSec: v.durationSec,
  }))

  stopIfAborted(options.signal)
  const draft = await generateValidated(counted, {
    ...quizPrompt({ sectionName: input.sectionName, videos: material, numQuestions: DRAFT_QUESTIONS }),
    schema: quizSchema,
    signal: options.signal,
    onUsage: options.onUsage,
  })

  const filtered = filterQuestions(draft.questions, input.videos)
  const dropped = filtered.dropped.map((d: DroppedQuestion) => d.reason)
  if (filtered.kept.length < QUIZ_QUESTIONS) throw new TooFewQuestionsError(filtered.kept.length)

  stopIfAborted(options.signal)
  const review = await generateValidated(counted, {
    ...validateQuizPrompt({
      sectionName: input.sectionName,
      questions: filtered.kept.map((q) => ({
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        videoId: q.videoId,
      })),
      videos: material,
    }),
    schema: verdictSchema,
    signal: options.signal,
    onUsage: options.onUsage,
  })

  const reviewed = applyVerdicts(filtered.kept, review.verdicts)
  dropped.push(...reviewed.dropped.map(() => 'review'))
  if (reviewed.kept.length < QUIZ_QUESTIONS) throw new TooFewQuestionsError(reviewed.kept.length)
  return { questions: reviewed.kept.slice(0, QUIZ_QUESTIONS), dropped, calls }
}

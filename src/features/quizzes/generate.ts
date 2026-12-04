import { generateValidated, type LlmProvider } from '../../server/ai'
import { quizPrompt, validateQuizPrompt } from '../../server/ai/prompts'
import { quizSchema, verdictSchema } from '../../server/ai/schemas'
import {
  applyVerdicts,
  filterQuestions,
  type DroppedQuestion,
  type QuizQuestion,
  type QuizSourceVideo,
} from './filter'

export interface SectionQuizInput {
  sectionName: string
  /** Only the videos of the section the student has completed. */
  videos: QuizSourceVideo[]
  numQuestions?: number
}

export interface SectionQuizResult {
  questions: QuizQuestion[]
  dropped: DroppedQuestion[]
}

/**
 * Pipeline: LLM drafts questions -> deterministic filter -> LLM reviews each question -> keep approved ones.
 * Cache the result per playlist section so identical sections are not regenerated for every student.
 */
export async function generateSectionQuiz(provider: LlmProvider, input: SectionQuizInput): Promise<SectionQuizResult> {
  const numQuestions = input.numQuestions ?? 5
  const material = input.videos.map((v) => ({
    id: v.id,
    title: v.title,
    description: v.description.slice(0, 2000),
    durationSec: v.durationSec,
  }))

  const draft = await generateValidated(provider, {
    ...quizPrompt({ sectionName: input.sectionName, videos: material, numQuestions }),
    schema: quizSchema,
  })

  const filtered = filterQuestions(draft.questions, input.videos)
  if (filtered.kept.length === 0) return { questions: [], dropped: filtered.dropped }

  const review = await generateValidated(provider, {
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
  })

  const reviewed = applyVerdicts(filtered.kept, review.verdicts)
  return { questions: reviewed.kept, dropped: [...filtered.dropped, ...reviewed.dropped] }
}

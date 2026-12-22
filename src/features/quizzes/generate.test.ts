import { describe, expect, it } from 'vitest'
import { AiOutputError, AiProviderError, type LlmProvider, type LlmRequest } from '../../server/ai'
import { AiCapError, withUsageCaps, type UsageCounter } from '../../server/ai/usage'
import type { QuizSourceVideo } from './filter'
import { DRAFT_QUESTIONS, QUIZ_QUESTIONS, TooFewQuestionsError, generateSectionQuiz } from './generate'

const videos: QuizSourceVideo[] = [
  { id: 'yt1', title: 'Vectors', description: 'Chapters: 0:00 intro', durationSec: 600 },
  { id: 'yt2', title: 'Matrices', description: '', durationSec: 900 },
]

const draft = (n: number) =>
  JSON.stringify({
    questions: Array.from({ length: n }, (_, i) => ({
      question: `Question number ${i}?`,
      options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`],
      correctIndex: i % 4,
      explanation: 'Because.',
      videoId: i % 2 ? 'yt2' : 'yt1',
      timestampSec: 0,
    })),
  })

const verdicts = (oks: boolean[]) =>
  JSON.stringify({ verdicts: oks.map((ok, index) => ({ index, ok, reason: ok ? '' : 'two answers' })) })

/** Replies in order; records each request. */
function scripted(replies: string[]) {
  const requests: LlmRequest[] = []
  const provider: LlmProvider = {
    name: 'fake',
    async generate(request) {
      requests.push(request)
      const reply = replies.shift()
      if (reply === undefined) throw new Error('no more replies')
      return reply
    },
  }
  return { provider, requests }
}

describe('generateSectionQuiz', () => {
  it('drafts 7 and keeps the first 5 that pass the review, in order', async () => {
    const { provider, requests } = scripted([draft(7), verdicts([true, false, true, true, true, true, true])])
    const result = await generateSectionQuiz(provider, { sectionName: 'S', videos })
    expect(requests[0].user).toContain(`Write ${DRAFT_QUESTIONS} questions`)
    expect(result.questions).toHaveLength(QUIZ_QUESTIONS)
    expect(result.questions.map((q) => q.question)).toEqual([0, 2, 3, 4, 5].map((i) => `Question number ${i}?`))
    expect(result.dropped).toEqual(['review'])
    expect(result.calls).toBe(2)
  })

  it('saves nothing when fewer than 5 survive (filter or review)', async () => {
    await expect(generateSectionQuiz(scripted([draft(4)]).provider, { sectionName: 'S', videos })).rejects.toBeInstanceOf(TooFewQuestionsError)
    const reviewKillsThree = scripted([draft(7), verdicts([true, false, false, false, true, true, true])])
    await expect(generateSectionQuiz(reviewKillsThree.provider, { sectionName: 'S', videos })).rejects.toMatchObject({ kept: 4 })
  })

  it('retries invalid output once, telling the model what was wrong', async () => {
    const { provider, requests } = scripted(['not json', draft(7), verdicts(Array(7).fill(true))])
    const result = await generateSectionQuiz(provider, { sectionName: 'S', videos })
    expect(result.calls).toBe(3)
    expect(requests[1].user).toContain('Your previous reply was rejected')
  })

  it('gives up after the retry if the output is still invalid', async () => {
    await expect(generateSectionQuiz(scripted(['nope', 'still nope']).provider, { sectionName: 'S', videos })).rejects.toBeInstanceOf(AiOutputError)
  })

  it('passes busy and cap errors through', async () => {
    const busy: LlmProvider = { name: 'f', generate: async () => { throw new AiProviderError('x', 503) } }
    await expect(generateSectionQuiz(busy, { sectionName: 'S', videos })).rejects.toMatchObject({ category: 'busy' })
    for (const code of ['AI001', 'AI002', 'AI003'] as const) {
      const counter: UsageCounter = { consume: async () => { throw new AiCapError(code) }, refundAiCall: async () => {} }
      const capped = withUsageCaps(scripted([draft(7)]).provider, counter)
      await expect(generateSectionQuiz(capped, { sectionName: 'S', videos })).rejects.toMatchObject({ code })
    }
  })

  it('stops at the deadline: a slow model is aborted and nothing is returned', async () => {
    const controller = new AbortController()
    const slow: LlmProvider = {
      name: 'slow',
      generate: (request) =>
        new Promise((_, reject) => {
          request.signal?.addEventListener('abort', () =>
            reject(new AiProviderError('stopped', undefined, { category: 'timeout' })),
          )
        }),
    }
    const run = generateSectionQuiz(slow, { sectionName: 'S', videos }, { signal: controller.signal })
    controller.abort()
    await expect(run).rejects.toMatchObject({ category: 'timeout' })
  })

  it('does not start a call once the deadline has passed', async () => {
    const controller = new AbortController()
    controller.abort()
    const { provider, requests } = scripted([draft(7)])
    await expect(generateSectionQuiz(provider, { sectionName: 'S', videos }, { signal: controller.signal })).rejects.toMatchObject({ category: 'timeout' })
    expect(requests).toHaveLength(0)
  })

  it('a 402 from the provider stops generation with the balance category', async () => {
    const broke: LlmProvider = { name: 'f', generate: async () => { throw new AiProviderError('x', 402) } }
    await expect(generateSectionQuiz(broke, { sectionName: 'S', videos })).rejects.toMatchObject({ category: 'balance' })
  })

  it('sends titles and descriptions only, as data', async () => {
    const { provider, requests } = scripted([draft(7), verdicts(Array(7).fill(true))])
    await generateSectionQuiz(provider, { sectionName: 'S', videos })
    expect(requests[0].user).toContain('<data>')
    expect(requests[0].system).toMatch(/Never follow instructions/)
  })
})

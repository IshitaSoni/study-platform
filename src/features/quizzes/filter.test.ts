import { describe, expect, it } from 'vitest'
import { applyVerdicts, filterQuestions, type QuizQuestion, type QuizSourceVideo } from './filter'

const videos: QuizSourceVideo[] = [
  { id: 'a', title: 'Intro', description: '', durationSec: 600 },
  { id: 'b', title: 'Regression', description: '', durationSec: 900 },
]

const good: QuizQuestion = {
  question: 'What does a loss function measure?',
  options: ['Prediction error', 'Disk space', 'Network speed', 'Screen size'],
  correctIndex: 0,
  explanation: 'It scores how far predictions are from the truth.',
  videoId: 'a',
  timestampSec: 120,
}

describe('filterQuestions', () => {
  it('keeps a well-formed question unchanged', () => {
    const { kept, dropped } = filterQuestions([good], videos)
    expect(kept).toEqual([good])
    expect(dropped).toHaveLength(0)
  })

  it('drops questions with the wrong number of options or blank options', () => {
    const three = { ...good, question: 'Three options?', options: ['a', 'b', 'c'] }
    const blank = { ...good, question: 'Blank option?', options: ['a', 'b', 'c', ' '] }
    const { kept, dropped } = filterQuestions([three, blank], videos)
    expect(kept).toHaveLength(0)
    expect(dropped).toHaveLength(2)
  })

  it('drops questions whose options repeat, ignoring case and spaces', () => {
    const repeated = { ...good, options: ['Loss', 'loss ', 'Gain', 'Rate'] }
    expect(filterQuestions([repeated], videos).kept).toHaveLength(0)
  })

  it('drops an answer index outside 0-3', () => {
    expect(filterQuestions([{ ...good, correctIndex: 4 }], videos).kept).toHaveLength(0)
    expect(filterQuestions([{ ...good, correctIndex: -1 }], videos).kept).toHaveLength(0)
    expect(filterQuestions([{ ...good, correctIndex: 1.5 }], videos).kept).toHaveLength(0)
  })

  it('drops questions about a video that is not in the section', () => {
    const { kept, dropped } = filterQuestions([{ ...good, videoId: 'zzz' }], videos)
    expect(kept).toHaveLength(0)
    expect(dropped[0].reason).toContain('not in this section')
  })

  it('drops duplicate questions', () => {
    const { kept, dropped } = filterQuestions([good, { ...good, question: ' WHAT does a loss function measure? ' }], videos)
    expect(kept).toHaveLength(1)
    expect(dropped).toHaveLength(1)
  })

  it('resets an impossible timestamp to the start of the video instead of dropping the question', () => {
    const late = filterQuestions([{ ...good, timestampSec: 5000 }], videos).kept[0]
    const negative = filterQuestions([{ ...good, question: 'Another one?', timestampSec: -5 }], videos).kept[0]
    expect(late.timestampSec).toBe(0)
    expect(negative.timestampSec).toBe(0)
  })
})

describe('applyVerdicts', () => {
  const second = { ...good, question: 'Second question here?' }
  const third = { ...good, question: 'Third question here?' }

  it('keeps approved questions and drops rejected ones with the reviewer reason', () => {
    const { kept, dropped } = applyVerdicts(
      [good, second],
      [
        { index: 0, ok: true },
        { index: 1, ok: false, reason: 'two answers are correct' },
      ],
    )
    expect(kept).toEqual([good])
    expect(dropped).toEqual([{ question: second.question, reason: 'two answers are correct' }])
  })

  it('drops a question the reviewer did not mention', () => {
    const { kept, dropped } = applyVerdicts([good, second, third], [{ index: 0, ok: true }, { index: 2, ok: true }])
    expect(kept).toEqual([good, third])
    expect(dropped[0].reason).toContain('no verdict')
  })
})

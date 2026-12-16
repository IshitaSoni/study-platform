/**
 * Deterministic checks on LLM-written quiz questions. A question that fails is dropped, never repaired,
 * except for an out-of-range timestamp, which falls back to the start of the video.
 */

export interface QuizQuestion {
  question: string
  options: string[]
  correctIndex: number
  explanation: string
  videoId: string
  timestampSec: number
}

export interface QuizSourceVideo {
  id: string
  title: string
  description: string
  durationSec: number
}

export interface DroppedQuestion {
  question: string
  reason: string
}

export interface Verdict {
  index: number
  ok: boolean
  reason?: string
}

export function filterQuestions(
  questions: QuizQuestion[],
  videos: QuizSourceVideo[],
): { kept: QuizQuestion[]; dropped: DroppedQuestion[] } {
  const durations = new Map(videos.map((v) => [v.id, v.durationSec]))
  const kept: QuizQuestion[] = []
  const dropped: DroppedQuestion[] = []
  const seenQuestions = new Set<string>()

  for (const q of questions) {
    const drop = (reason: string) => dropped.push({ question: q.question, reason })

    if (q.question.trim() === '') {
      drop('empty question')
      continue
    }
    if (q.options.length !== 4 || q.options.some((o) => o.trim() === '')) {
      drop('needs exactly four non-empty options')
      continue
    }
    const normalised = q.options.map((o) => o.trim().toLowerCase())
    if (new Set(normalised).size !== 4) {
      drop('options are not all different')
      continue
    }
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
      drop('correct answer index is out of range')
      continue
    }
    const duration = durations.get(q.videoId)
    if (duration === undefined) {
      drop('refers to a video that is not in this section')
      continue
    }
    const key = q.question.trim().toLowerCase()
    if (seenQuestions.has(key)) {
      drop('duplicate question')
      continue
    }
    seenQuestions.add(key)

    const inRange = Number.isFinite(q.timestampSec) && q.timestampSec >= 0 && q.timestampSec < duration
    kept.push({ ...q, timestampSec: inRange ? Math.floor(q.timestampSec) : 0 })
  }
  return { kept, dropped }
}

/** Keep only questions the reviewer approved. A question with no verdict is dropped (the safe default). */
export function applyVerdicts(
  questions: QuizQuestion[],
  verdicts: Verdict[],
): { kept: QuizQuestion[]; dropped: DroppedQuestion[] } {
  const byIndex = new Map<number, Verdict>()
  for (const verdict of verdicts) byIndex.set(verdict.index, verdict)

  const kept: QuizQuestion[] = []
  const dropped: DroppedQuestion[] = []
  questions.forEach((q, index) => {
    const verdict = byIndex.get(index)
    if (verdict === undefined) dropped.push({ question: q.question, reason: 'reviewer gave no verdict' })
    else if (!verdict.ok) dropped.push({ question: q.question, reason: verdict.reason || 'rejected by reviewer' })
    else kept.push(q)
  })
  return { kept, dropped }
}

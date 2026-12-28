/**
 * Deterministic checks and a fallback for the LLM's sectioning of a playlist.
 * The LLM proposes section names and boundaries; this code decides whether to trust them.
 */

export interface SectionVideo {
  id: string
  durationSec: number
}

export interface SectionDraft {
  name: string
  videoIds: string[]
}

export type SectionCheck = { ok: true } | { ok: false; reason: string }

export const MIN_SECTIONS = 1
export const MAX_SECTIONS = 8

export function checkSections(videos: SectionVideo[], sections: SectionDraft[]): SectionCheck {
  if (sections.length < MIN_SECTIONS || sections.length > MAX_SECTIONS) {
    return { ok: false, reason: `expected ${MIN_SECTIONS} to ${MAX_SECTIONS} sections, got ${sections.length}` }
  }
  if (sections.some((s) => s.name.trim() === '')) {
    return { ok: false, reason: 'a section has an empty name' }
  }
  if (sections.some((s) => s.videoIds.length === 0)) {
    return { ok: false, reason: 'a section has no videos' }
  }
  const flat = sections.flatMap((s) => s.videoIds)
  if (flat.length !== videos.length) {
    return { ok: false, reason: 'sections do not cover every video exactly once' }
  }
  for (let i = 0; i < flat.length; i++) {
    if (flat[i] !== videos[i].id) {
      return { ok: false, reason: 'sections must keep playlist order and use only known video ids' }
    }
  }
  return { ok: true }
}

export interface SectionStart {
  name: string
  /** Number of the section's first video, counting from 1 in playlist order. */
  firstVideo: number
}

/**
 * Turns the AI's section starts into sections. Each section runs from its first video to the
 * video before the next section's start. Refuses (with a reason the model can be told) when
 * the first section does not start at video 1, the numbers do not strictly increase, or a
 * number is past the last video.
 */
export function sectionsFromStarts(
  videos: SectionVideo[],
  starts: SectionStart[],
): { ok: true; sections: SectionDraft[] } | { ok: false; reason: string } {
  if (starts.length < MIN_SECTIONS || starts.length > MAX_SECTIONS) {
    return { ok: false, reason: `use ${MIN_SECTIONS} to ${MAX_SECTIONS} sections, not ${starts.length}` }
  }
  if (starts[0].firstVideo !== 1) return { ok: false, reason: 'the first section must have firstVideo 1' }
  for (let i = 1; i < starts.length; i++) {
    if (starts[i].firstVideo <= starts[i - 1].firstVideo) {
      return { ok: false, reason: 'firstVideo numbers must strictly increase' }
    }
  }
  if (starts[starts.length - 1].firstVideo > videos.length) {
    return { ok: false, reason: `firstVideo must be at most ${videos.length}, the number of the last video` }
  }
  if (starts.some((s) => s.name.trim() === '')) return { ok: false, reason: 'every section needs a name' }
  const names = starts.map((s) => s.name.trim().toLowerCase())
  if (new Set(names).size !== names.length) return { ok: false, reason: 'every section needs a different name' }
  const sections = starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].firstVideo - 1 : videos.length
    return { name: start.name.trim(), videoIds: videos.slice(start.firstVideo - 1, end).map((v) => v.id) }
  })
  return { ok: true, sections }
}

/** Split videos into `count` contiguous sections of roughly equal duration. */
export function fallbackSections(videos: SectionVideo[], count: number): SectionDraft[] {
  if (videos.length === 0) return []
  const n = Math.min(Math.max(1, Math.floor(count)), videos.length, MAX_SECTIONS)
  const total = videos.reduce((sum, v) => sum + v.durationSec, 0)

  const sections: SectionDraft[] = []
  let current: string[] = []
  let cumulative = 0

  videos.forEach((video, index) => {
    current.push(video.id)
    cumulative += video.durationSec
    const remainingVideos = videos.length - index - 1
    const sectionsLeft = n - sections.length - 1
    const boundary = (total * (sections.length + 1)) / n
    if (
      sectionsLeft > 0 &&
      remainingVideos >= sectionsLeft &&
      (cumulative >= boundary || remainingVideos === sectionsLeft)
    ) {
      sections.push({ name: `Part ${sections.length + 1}`, videoIds: current })
      current = []
    }
  })
  sections.push({ name: `Part ${sections.length + 1}`, videoIds: current })
  return sections
}

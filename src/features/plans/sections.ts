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

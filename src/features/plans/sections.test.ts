import { describe, expect, it } from 'vitest'
import { checkSections, fallbackSections, sectionsFromStarts } from './sections'

const videos = (durations: number[]) => durations.map((d, i) => ({ id: `v${i + 1}`, durationSec: d }))

describe('checkSections', () => {
  const v = videos([600, 600, 600, 600])

  it('accepts contiguous sections that cover every video once', () => {
    const result = checkSections(v, [
      { name: 'Intro', videoIds: ['v1', 'v2'] },
      { name: 'Core', videoIds: ['v3', 'v4'] },
    ])
    expect(result.ok).toBe(true)
  })

  it('rejects a missing, duplicated or unknown video', () => {
    expect(checkSections(v, [{ name: 'A', videoIds: ['v1', 'v2', 'v3'] }]).ok).toBe(false)
    expect(checkSections(v, [{ name: 'A', videoIds: ['v1', 'v1', 'v3', 'v4'] }]).ok).toBe(false)
    expect(checkSections(v, [{ name: 'A', videoIds: ['v1', 'v2', 'v3', 'zzz'] }]).ok).toBe(false)
  })

  it('rejects reordered videos', () => {
    const result = checkSections(v, [
      { name: 'A', videoIds: ['v2', 'v1'] },
      { name: 'B', videoIds: ['v3', 'v4'] },
    ])
    expect(result.ok).toBe(false)
  })

  it('rejects empty names, empty sections and too many sections', () => {
    expect(checkSections(v, [{ name: ' ', videoIds: ['v1', 'v2', 'v3', 'v4'] }]).ok).toBe(false)
    expect(
      checkSections(v, [
        { name: 'A', videoIds: ['v1', 'v2', 'v3', 'v4'] },
        { name: 'B', videoIds: [] },
      ]).ok,
    ).toBe(false)
    expect(checkSections(v, []).ok).toBe(false)
    const many = videos(Array.from({ length: 9 }, () => 60))
    const nine = many.map((m, i) => ({ name: `S${i}`, videoIds: [m.id] }))
    expect(checkSections(many, nine).ok).toBe(false)
  })
})

describe('fallbackSections', () => {
  it('splits into the requested number of contiguous sections that pass the check', () => {
    const v = videos(Array.from({ length: 10 }, () => 600))
    const sections = fallbackSections(v, 4)
    expect(sections).toHaveLength(4)
    expect(checkSections(v, sections).ok).toBe(true)
    expect(sections.map((s) => s.name)).toEqual(['Part 1', 'Part 2', 'Part 3', 'Part 4'])
  })

  it('balances by duration, not by video count', () => {
    // one huge video then many short ones
    const v = videos([6000, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600])
    const sections = fallbackSections(v, 2)
    expect(sections[0].videoIds).toEqual(['v1'])
    expect(checkSections(v, sections).ok).toBe(true)
  })

  it('never makes more sections than videos', () => {
    const v = videos([600, 600])
    const sections = fallbackSections(v, 5)
    expect(sections).toHaveLength(2)
    expect(checkSections(v, sections).ok).toBe(true)
  })

  it('handles a single video and an empty list', () => {
    expect(fallbackSections(videos([600]), 4)).toEqual([{ name: 'Part 1', videoIds: ['v1'] }])
    expect(fallbackSections([], 3)).toEqual([])
  })

  it('always covers every video for many shapes', () => {
    for (let count = 1; count <= 30; count++) {
      for (let sectionsWanted = 1; sectionsWanted <= 8; sectionsWanted++) {
        const v = videos(Array.from({ length: count }, (_, i) => 300 + ((i * 137) % 900)))
        const sections = fallbackSections(v, sectionsWanted)
        expect(checkSections(v, sections).ok).toBe(true)
      }
    }
  })
})

describe("sectionsFromStarts", () => {
  const vids = ["a", "b", "c", "d", "e"].map((id) => ({ id, durationSec: 60 }));

  it("runs each section up to the next one's first video", () => {
    expect(sectionsFromStarts(vids, [{ name: " One ", firstVideo: 1 }, { name: "Two", firstVideo: 3 }, { name: "Three", firstVideo: 5 }])).toEqual({
      ok: true,
      sections: [
        { name: "One", videoIds: ["a", "b"] },
        { name: "Two", videoIds: ["c", "d"] },
        { name: "Three", videoIds: ["e"] },
      ],
    });
  });

  it("covers every video exactly once, in order, whatever the starts", () => {
    const result = sectionsFromStarts(vids, [{ name: "All", firstVideo: 1 }]);
    expect(result.ok && result.sections.flatMap((s) => s.videoIds)).toEqual(["a", "b", "c", "d", "e"]);
    expect(result.ok && checkSections(vids, result.sections).ok).toBe(true);
  });

  it.each([
    [[{ name: "A", firstVideo: 2 }], "firstVideo 1"],
    [[{ name: "A", firstVideo: 1 }, { name: "B", firstVideo: 1 }], "strictly increase"],
    [[{ name: "A", firstVideo: 1 }, { name: "B", firstVideo: 4 }, { name: "C", firstVideo: 2 }], "strictly increase"],
    [[{ name: "A", firstVideo: 1 }, { name: "B", firstVideo: 6 }], "at most 5"],
    [[{ name: "A", firstVideo: 1 }, { name: " ", firstVideo: 2 }], "name"],
    [[], "1 to 8"],
    [Array.from({ length: 9 }, (_, i) => ({ name: `S${i}`, firstVideo: i + 1 })), "1 to 8"],
  ])("refuses %j with a reason", (starts, reason) => {
    const result = sectionsFromStarts(Array.from({ length: 10 }, (_, i) => ({ id: `v${i}`, durationSec: 60 })).slice(0, starts.length > 8 ? 10 : 5), starts);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toContain(reason);
  });
});

import { isEmptyNote, noteTimestamps, readNote, type NoteDoc } from "./content";

/**
 * A plan's notes grouped by section and video, in plan order. Pure; used by the notes page
 * and the Markdown export. Notes are only taken through the validated structure (readNote),
 * so stored content that does not pass the schema is skipped rather than shown.
 */

export interface GroupableSection {
  id: string;
  name: string;
  videos: { id: string; title: string; youtube_video_id: string }[];
}

export interface StoredNote {
  video_id: string;
  content: unknown;
  updated_at: string;
}

export interface NoteEntry {
  videoId: string;
  title: string;
  youtubeId: string;
  doc: NoteDoc;
  updatedAt: string;
  /** The note's timestamps, in seconds, each once, earliest first. */
  timestamps: number[];
}

export interface NoteGroup {
  sectionId: string;
  name: string;
  notes: NoteEntry[];
}

/**
 * `sections` are in plan order, each with its videos in plan order. Notes can arrive in any
 * order. Videos without a note, or with an empty one, are skipped, and so are sections left
 * with no notes. A video listed in two sections is shown once, under the first.
 */
export function groupPlanNotes(sections: GroupableSection[], notes: StoredNote[]): NoteGroup[] {
  const byVideo = new Map<string, { doc: NoteDoc; updatedAt: string }>();
  for (const note of notes) {
    const doc = readNote(note.content);
    if (doc && !isEmptyNote(doc)) byVideo.set(note.video_id, { doc, updatedAt: note.updated_at });
  }
  const seen = new Set<string>();
  const groups: NoteGroup[] = [];
  for (const section of sections) {
    const entries: NoteEntry[] = [];
    for (const video of section.videos) {
      const note = byVideo.get(video.id);
      if (!note || seen.has(video.id)) continue;
      seen.add(video.id);
      entries.push({
        videoId: video.id,
        title: video.title,
        youtubeId: video.youtube_video_id,
        doc: note.doc,
        updatedAt: note.updatedAt,
        timestamps: noteTimestamps(note.doc),
      });
    }
    if (entries.length > 0) groups.push({ sectionId: section.id, name: section.name, notes: entries });
  }
  return groups;
}

/** How many notes the groups hold. */
export const noteCount = (groups: NoteGroup[]) => groups.reduce((n, g) => n + g.notes.length, 0);

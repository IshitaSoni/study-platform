import { generateValidated, type LlmProvider } from "@/server/ai";
import { sectionPlaylistPrompt } from "@/server/ai/prompts";
import { sectionSchema } from "@/server/ai/schemas";
import { targetSectionCount } from "./build-plan";
import { checkSections, fallbackSections, type SectionDraft } from "./sections";

export interface SectionVideoInfo {
  id: string;
  title: string;
  durationSec: number;
}

export interface ProposedSections {
  sections: SectionDraft[];
  /** False when the AI could not be used and the course was split evenly by length. */
  namedByAi: boolean;
  /** Why the AI could not be used, when it threw (a limit, an outage, a missing setting). */
  failure?: unknown;
}

/**
 * The AI proposes names and boundaries; deterministic code decides whether to trust them.
 * Any failure (limit, outage, unusable reply) falls back to even sections, so a plan can
 * still be made.
 */
export async function proposeSections(
  provider: LlmProvider,
  subject: string,
  videos: SectionVideoInfo[],
): Promise<ProposedSections> {
  const target = targetSectionCount(videos.length);
  try {
    const reply = await generateValidated(provider, {
      ...sectionPlaylistPrompt({
        subject,
        targetSections: target,
        videos: videos.map((v) => ({
          id: v.id,
          title: v.title,
          durationMin: Math.round(v.durationSec / 60),
        })),
      }),
      schema: sectionSchema,
    });
    const sections = reply.sections.map((s) => ({ name: s.name.trim(), videoIds: s.videoIds }));
    if (checkSections(videos, sections).ok) return { sections, namedByAi: true };
  } catch (failure) {
    return { sections: fallbackSections(videos, target), namedByAi: false, failure };
  }
  return { sections: fallbackSections(videos, target), namedByAi: false };
}

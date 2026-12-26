import { AiOutputError, AiProviderError, generateValidated, type LlmProvider, type Validator } from "@/server/ai";
import { sectionPlaylistPrompt } from "@/server/ai/prompts";
import { sectionStartsSchema } from "@/server/ai/schemas";
import { AiCapError } from "@/server/ai/usage";
import { targetSectionCount } from "./build-plan";
import { checkSections, fallbackSections, sectionsFromStarts, type SectionDraft } from "./sections";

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
 * The longest the section step may take, retry included. Past it the call is stopped and the
 * course is split evenly; well inside Vercel Hobby's 300-second function limit.
 */
export const SECTION_DEADLINE_MS = 90_000;

/** Why the AI's sections were not used. A fixed category only: never the prompt or the reply. */
export type SectionFailureCategory = "invalid_reply" | "check_failed" | "provider" | "cap" | "other";

export function sectionFailureCategory(failure: unknown): SectionFailureCategory {
  if (failure instanceof AiOutputError) return "invalid_reply";
  if (failure instanceof AiProviderError) return "provider";
  if (failure instanceof AiCapError) return "cap";
  return "other";
}

/** The reply schema plus the playlist-specific rules, so a retry tells the model what was wrong. */
function startsValidator(videos: SectionVideoInfo[]): Validator<SectionDraft[]> {
  return {
    safeParse(value: unknown) {
      const parsed = sectionStartsSchema.safeParse(value);
      if (!parsed.success) return { success: false, error: { message: parsed.error.message } };
      const built = sectionsFromStarts(videos, parsed.data.sections);
      return built.ok ? { success: true, data: built.sections } : { success: false, error: { message: built.reason } };
    },
  };
}

/**
 * The AI proposes names and where each section starts; deterministic code builds the sections
 * and decides whether to trust them. At most two model calls (one retry that says what was
 * wrong), each counted by the provider's usage cap before it is sent. Any failure (limit,
 * outage, timeout, unusable reply) falls back to even sections, so a plan can still be made.
 */
export async function proposeSections(
  provider: LlmProvider,
  subject: string,
  videos: SectionVideoInfo[],
  options: { deadlineMs?: number; log?: (category: SectionFailureCategory) => void } = {},
): Promise<ProposedSections> {
  const target = targetSectionCount(videos.length);
  const log = options.log ?? ((category) => console.warn("[ai] sections not used", { category }));
  try {
    const sections = await generateValidated(provider, {
      ...sectionPlaylistPrompt({
        subject,
        targetSections: target,
        videos: videos.map((v, i) => ({ n: i + 1, title: v.title, durationMin: Math.round(v.durationSec / 60) })),
      }),
      schema: startsValidator(videos),
      signal: AbortSignal.timeout(options.deadlineMs ?? SECTION_DEADLINE_MS),
    });
    // Built by our own code, so this holds; kept as the last guard before anything is saved.
    if (checkSections(videos, sections).ok) return { sections, namedByAi: true };
    log("check_failed");
  } catch (failure) {
    log(sectionFailureCategory(failure));
    return { sections: fallbackSections(videos, target), namedByAi: false, failure };
  }
  return { sections: fallbackSections(videos, target), namedByAi: false };
}

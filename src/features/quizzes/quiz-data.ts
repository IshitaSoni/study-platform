import "server-only";
import type { PlanDetail } from "@/server/db/plans";
import { liveQuizzes, openedQuizIds, planAttempts, quizAllowance, type Allowance, type AttemptSummary } from "@/server/db/quizzes";
import { usageStatus, type UsageStatus } from "@/server/db/usage";
import { SECTION_VARIANT } from "./rules";
import { sectionKey } from "./section-key";

export interface SectionQuizState {
  sectionId: string;
  name: string;
  videoIds: string[];
  /** Quizzes of this section the student has opened and that are still live: retakes. */
  opened: { id: string; variant: number }[];
  /** The live section-end quiz, if one has been written (opened or not). */
  sectionQuizId: string | null;
  attempts: AttemptSummary[];
}

export interface QuizOverview {
  sections: SectionQuizState[];
  allowance: Allowance;
  usage: UsageStatus | null;
}

/** Everything the plan page shows about quizzes, read with the student's own session. */
export async function loadQuizOverview(detail: PlanDetail, active: boolean): Promise<QuizOverview> {
  const [live, opened, attempts, allowance, usage] = await Promise.all([
    liveQuizzes(detail.plan.playlist_id),
    openedQuizIds(),
    planAttempts(detail.plan.id),
    quizAllowance(),
    // Only needed to say whether new quizzes are paused; never blocks the page.
    active ? usageStatus().catch(() => null) : Promise.resolve(null),
  ]);
  return {
    allowance,
    usage,
    sections: detail.sections.map((section) => {
      const key = sectionKey(section.videos.map((v) => v.youtube_video_id));
      const mine = live.filter((q) => q.sectionKey === key);
      return {
        sectionId: section.id,
        name: section.name,
        videoIds: section.videos.map((v) => v.id),
        opened: mine.filter((q) => opened.has(q.id)).sort((a, b) => a.variant - b.variant),
        sectionQuizId: mine.find((q) => q.variant === SECTION_VARIANT)?.id ?? null,
        attempts: attempts.filter((a) => a.sectionId === section.id),
      };
    }),
  };
}

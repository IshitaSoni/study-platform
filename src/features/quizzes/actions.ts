"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getProviderFromEnv, logAiFailure } from "@/server/ai";
import { AI_CALLS_PER_QUIZ, AiCapError, withUsageCaps } from "@/server/ai/usage";
import { getCache } from "@/server/cache";
import { getVerifiedUser } from "@/server/db/auth";
import { getPlanDetail } from "@/server/db/plans";
import { saveQuiz } from "@/server/db/quiz-catalogue";
import {
  QuizRefusedError,
  liveQuizzes,
  openedQuizIds,
  quizAllowance,
  reportQuestion,
  submitAttempt,
  unlockQuiz,
} from "@/server/db/quizzes";
import { dbUsageCounter, usageStatus } from "@/server/db/usage";
import { fetchPlaylist } from "@/server/youtube/client";
import { QUIZ_DEADLINE_MS, generateSectionQuiz, type SectionQuizResult } from "./generate";
import { QUIZ_GENERIC, quizErrorMessage, refusalMessage } from "./messages";
import { SECTION_VARIANT, nextExtraVariant, quizHref, videosLeft } from "./rules";
import { sectionKey } from "./section-key";

// Nothing in this file may log quiz content, notes, emails, user ids or keys.

export type StartQuizState = { status: "idle" } | { status: "error"; message: string };

const showSetupDetail = process.env.NODE_ENV !== "production";
const SIGNED_OUT = "Please sign in again to continue.";

const startSchema = z.object({
  planId: z.uuid(),
  sectionId: z.uuid(),
  kind: z.enum(["section", "extra"]),
});

/** One line per quiz written or failed: numbers and fixed categories only. */
function logGeneration(fields: Record<string, unknown>) {
  console.info("[quiz] write", fields);
}

/**
 * Opens a section's quiz: the section-end quiz, or an extra one. Reuses a written quiz when
 * there is one; otherwise writes it (draft, checks, review), saves it in one transaction, and
 * only then opens it, so a failed or slow generation never uses one of the student's 3.
 */
export async function startQuizAction(_previous: StartQuizState, formData: FormData): Promise<StartQuizState> {
  const user = await getVerifiedUser();
  if (!user) return { status: "error", message: SIGNED_OUT };
  const parsed = startSchema.safeParse({
    planId: formData.get("planId"),
    sectionId: formData.get("sectionId"),
    kind: formData.get("kind"),
  });
  if (!parsed.success) return { status: "error", message: QUIZ_GENERIC };
  const { planId, sectionId, kind } = parsed.data;

  let target: string;
  try {
    const detail = await getPlanDetail(user.id, planId);
    const section = detail?.sections.find((s) => s.id === sectionId);
    if (!detail || !section) return { status: "error", message: QUIZ_GENERIC };
    if (detail.plan.status !== "active") return { status: "error", message: refusalMessage("not_active") };
    if (videosLeft(section.videos.map((v) => v.id), detail.completedVideoIds) > 0) {
      return { status: "error", message: refusalMessage("not_finished") };
    }

    const key = sectionKey(section.videos.map((v) => v.youtube_video_id));
    const [live, opened] = await Promise.all([liveQuizzes(detail.plan.playlist_id), openedQuizIds()]);
    const mine = live.filter((q) => q.sectionKey === key);

    // Which quiz: an existing one (opened = a free retake) or a variant to write.
    let quizId: string | null = null;
    let variant = SECTION_VARIANT;
    if (kind === "section") {
      quizId = mine.find((q) => q.variant === SECTION_VARIANT)?.id ?? null;
    } else {
      const choice = nextExtraVariant(
        mine.map((q) => q.variant),
        mine.filter((q) => opened.has(q.id)).map((q) => q.variant),
      );
      if (choice.kind === "none") {
        return { status: "error", message: "You’ve taken every extra quiz for this section. You can retake any of them." };
      }
      variant = choice.variant;
      quizId = choice.kind === "existing" ? (mine.find((q) => q.variant === variant)?.id ?? null) : null;
    }

    if (quizId && opened.has(quizId)) redirect(quizHref(planId, sectionId, quizId));

    // A new quiz for this student: check the week's allowance before any AI call.
    const allowance = await quizAllowance();
    if (allowance.remaining <= 0) {
      return { status: "error", message: refusalMessage("weekly_limit", allowance) };
    }

    if (!quizId) {
      const usage = await usageStatus();
      if (usage.aiPaused) {
        return { status: "error", message: quizErrorMessage(new AiCapError(usage.aiPaused === "month" ? "AI003" : "AI002")) };
      }
      if (usage.aiCallsLeft < AI_CALLS_PER_QUIZ) {
        return { status: "error", message: quizErrorMessage(new AiCapError("AI001")) };
      }
      quizId = await writeQuiz(detail, section, key, variant);
    }

    try {
      await unlockQuiz(planId, sectionId, quizId);
    } catch (error) {
      if (error instanceof QuizRefusedError) {
        return { status: "error", message: refusalMessage(error.reason, allowance) };
      }
      throw error;
    }
    target = quizHref(planId, sectionId, quizId);
  } catch (error) {
    if (isRedirect(error)) throw error;
    if (error instanceof QuizRefusedError) return { status: "error", message: refusalMessage(error.reason) };
    return { status: "error", message: quizErrorMessage(error, showSetupDetail) };
  }
  redirect(target);
}

/** next/navigation's redirect works by throwing; let it through. */
function isRedirect(error: unknown): boolean {
  return typeof error === "object" && error !== null && "digest" in error && String((error as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
}

type Section = NonNullable<Awaited<ReturnType<typeof getPlanDetail>>>["sections"][number];

async function writeQuiz(
  detail: NonNullable<Awaited<ReturnType<typeof getPlanDetail>>>,
  section: Section,
  key: string,
  variant: number,
): Promise<string> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), QUIZ_DEADLINE_MS);
  let model: string | null = null;
  let result: SectionQuizResult | null = null;
  try {
    const provider = withUsageCaps(getProviderFromEnv(), dbUsageCounter);
    const descriptions = await videoDescriptions(detail.plan.playlists?.youtube_playlist_id);
    result = await generateSectionQuiz(
      provider,
      {
        sectionName: section.name,
        videos: section.videos.map((v) => ({
          id: v.youtube_video_id,
          title: v.title,
          description: descriptions.get(v.youtube_video_id) ?? "",
          durationSec: v.duration_seconds,
        })),
      },
      { signal: controller.signal, onUsage: (u) => void (model = u.model ?? model) },
    );
    if (controller.signal.aborted) throw new Error("deadline");
    const rowIds = new Map(section.videos.map((v) => [v.youtube_video_id, v.id]));
    const id = await saveQuiz({
      playlistId: detail.plan.playlist_id,
      sectionKey: key,
      variant,
      sectionName: section.name,
      model: model ?? provider.name,
      questions: result.questions.map((q) => ({
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        sourceVideoId: rowIds.get(q.videoId)!,
        timestampSeconds: q.timestampSec,
      })),
    });
    logGeneration({ outcome: "saved", quiz: id, variant, dropped: countReasons(result.dropped), calls: result.calls, ms: Date.now() - started });
    return id;
  } catch (error) {
    logAiFailure(error, "write-quiz");
    logGeneration({ outcome: outcomeOf(error), variant, ms: Date.now() - started });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function countReasons(reasons: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const reason of reasons) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}

function outcomeOf(error: unknown): string {
  if (error instanceof AiCapError) return "cap";
  if (error && typeof error === "object" && "category" in error) return String((error as { category: unknown }).category);
  if (error instanceof Error && error.name === "TooFewQuestionsError") return "too_few";
  if (error instanceof Error && error.name === "AiOutputError") return "invalid";
  return "failed";
}

/** Video descriptions from the cached playlist fetch (1 to 3 YouTube units). Empty on failure. */
async function videoDescriptions(youtubePlaylistId: string | undefined): Promise<Map<string, string>> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!youtubePlaylistId || !apiKey) return new Map();
  try {
    const playlist = await fetchPlaylist(youtubePlaylistId, { apiKey, cache: getCache() });
    return new Map(playlist.videos.map((v) => [v.id, v.description]));
  } catch {
    console.warn("[quiz] descriptions unavailable; using titles only");
    return new Map();
  }
}

export type SubmitQuizState = { status: "idle" } | { status: "error"; message: string };

const submitSchema = z.object({ planId: z.uuid(), sectionId: z.uuid(), quizId: z.uuid() });

/** Sends the answers; the database grades and dates the attempt. Then shows the results. */
export async function submitQuizAction(_previous: SubmitQuizState, formData: FormData): Promise<SubmitQuizState> {
  const user = await getVerifiedUser();
  if (!user) return { status: "error", message: SIGNED_OUT };
  const parsed = submitSchema.safeParse({
    planId: formData.get("planId"),
    sectionId: formData.get("sectionId"),
    quizId: formData.get("quizId"),
  });
  if (!parsed.success) return { status: "error", message: QUIZ_GENERIC };
  const answers: Record<string, number> = {};
  for (const [name, value] of formData.entries()) {
    if (!name.startsWith("answer:")) continue;
    const id = name.slice("answer:".length);
    const index = Number(value);
    if (z.uuid().safeParse(id).success && Number.isInteger(index)) answers[id] = index;
  }

  let attemptId: string;
  try {
    attemptId = await submitAttempt(parsed.data.planId, parsed.data.sectionId, parsed.data.quizId, answers);
  } catch (error) {
    if (error instanceof QuizRefusedError) return { status: "error", message: refusalMessage(error.reason) };
    return { status: "error", message: QUIZ_GENERIC };
  }
  redirect(`/plans/${parsed.data.planId}/quizzes/results/${attemptId}`);
}

export type ReportState = { status: "idle" } | { status: "saved" } | { status: "error"; message: string };

const reportSchema = z.object({
  questionId: z.uuid(),
  reason: z.string().trim().max(500, "Please keep the reason under 500 characters.").optional(),
});

/** "Report this question": one report per student per question. */
export async function reportQuestionAction(_previous: ReportState, formData: FormData): Promise<ReportState> {
  const user = await getVerifiedUser();
  if (!user) return { status: "error", message: SIGNED_OUT };
  const parsed = reportSchema.safeParse({
    questionId: formData.get("questionId"),
    reason: formData.get("reason") ?? undefined,
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message };
  try {
    await reportQuestion(user.id, parsed.data.questionId, parsed.data.reason || null);
    return { status: "saved" };
  } catch {
    return { status: "error", message: "We could not send the report. Please try again." };
  }
}

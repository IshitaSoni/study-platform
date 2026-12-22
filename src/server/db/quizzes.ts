import "server-only";
import { createClient } from "./supabase-server";

/**
 * Quiz reads and writes with the student's own session (row-level security applies). The
 * database grades attempts, dates them and enforces the weekly limit (migration
 * 20261222090000); answers and explanations are only readable through quiz_attempt_review,
 * for the student's own submitted attempts.
 */

export type QuizRefusal =
  | "not_active" // PL005
  | "not_finished" // QZ001
  | "weekly_limit" // QZ002
  | "bad_answers" // QZ003
  | "not_in_plan" // QZ004
  | "replaced" // QZ005
  | "not_opened" // QZ006
  | "incomplete" // QZ007
  | "failed";

const CODES: Record<string, QuizRefusal> = {
  PL005: "not_active",
  QZ001: "not_finished",
  QZ002: "weekly_limit",
  QZ003: "bad_answers",
  QZ004: "not_in_plan",
  QZ005: "replaced",
  QZ006: "not_opened",
  QZ007: "incomplete",
};

export class QuizRefusedError extends Error {
  constructor(readonly reason: QuizRefusal) {
    super(`Quiz refused: ${reason}`);
    this.name = "QuizRefusedError";
  }
}

function refused(where: string, code: string | undefined): QuizRefusedError {
  const reason = code ? CODES[code] : undefined;
  if (reason) return new QuizRefusedError(reason);
  // Error code only; never row data.
  console.error(`[db] ${where} failed`, code ?? "unknown");
  return new QuizRefusedError("failed");
}

export interface LiveQuiz {
  id: string;
  sectionKey: string;
  variant: number;
}

/** Live (not retired) quizzes of a playlist. RLS: only playlists in the student's own plans. */
export async function liveQuizzes(playlistId: string): Promise<LiveQuiz[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quizzes")
    .select("id, section_key, variant")
    .eq("playlist_id", playlistId)
    .is("retired_at", null);
  if (error) throw refused("liveQuizzes", error.code);
  return data.map((q) => ({ id: q.id, sectionKey: q.section_key, variant: q.variant }));
}

/** The quizzes this student has opened (any plan, any week). */
export async function openedQuizIds(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("quiz_unlocks").select("quiz_id");
  if (error) throw refused("openedQuizIds", error.code);
  return new Set(data.map((u) => u.quiz_id));
}

export interface Allowance {
  limit: number;
  used: number;
  remaining: number;
  resetsOn: string;
}

export async function quizAllowance(): Promise<Allowance> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quiz_allowance").single();
  if (error || !data) throw refused("quiz_allowance", error?.code);
  return { limit: data.weekly_limit, used: data.used, remaining: data.remaining, resetsOn: data.resets_on };
}

export async function unlockQuiz(planId: string, sectionId: string, quizId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlock_quiz", { p_plan: planId, p_section: sectionId, p_quiz: quizId });
  if (error) throw refused("unlock_quiz", error.code);
}

export interface QuizForStudent {
  id: string;
  sectionName: string;
  variant: number;
  retired: boolean;
  questions: { id: string; question: string; options: string[]; position: number }[];
}

/** A quiz's questions and options, without answers or explanations. */
export async function quizForStudent(quizId: string): Promise<QuizForStudent | null> {
  const supabase = await createClient();
  const [quiz, questions] = await Promise.all([
    supabase.from("quizzes").select("id, section_name, variant, retired_at").eq("id", quizId).maybeSingle(),
    supabase.from("questions").select("id, question, options, position").eq("quiz_id", quizId).order("position"),
  ]);
  if (quiz.error || questions.error) throw refused("quizForStudent", (quiz.error ?? questions.error)?.code);
  if (!quiz.data) return null;
  return {
    id: quiz.data.id,
    sectionName: quiz.data.section_name,
    variant: quiz.data.variant,
    retired: quiz.data.retired_at !== null,
    questions: questions.data.map((q) => ({
      id: q.id,
      question: q.question,
      options: Array.isArray(q.options) ? q.options.map(String) : [],
      position: q.position,
    })),
  };
}

/** Submits answers ({ questionId: optionIndex }); the database grades it. Returns the attempt id. */
export async function submitAttempt(
  planId: string,
  sectionId: string,
  quizId: string,
  answers: Record<string, number>,
): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_quiz_attempt", {
    p_plan: planId,
    p_section: sectionId,
    p_quiz: quizId,
    p_answers: answers,
  });
  if (error || !data) throw refused("submit_quiz_attempt", error?.code);
  return data;
}

export interface AttemptSummary {
  id: string;
  quizId: string;
  sectionId: string | null;
  score: number;
  total: number;
  takenAt: string;
}

/** The student's attempts in one plan, newest first. */
export async function planAttempts(planId: string): Promise<AttemptSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("id, quiz_id, section_id, score, total, taken_at")
    .eq("plan_id", planId)
    .order("taken_at", { ascending: false });
  if (error) throw refused("planAttempts", error.code);
  return data.map((a) => ({
    id: a.id,
    quizId: a.quiz_id,
    sectionId: a.section_id,
    score: a.score,
    total: a.total,
    takenAt: a.taken_at,
  }));
}

export interface AttemptReview {
  attempt: AttemptSummary & { planId: string };
  questions: {
    id: string;
    question: string;
    options: string[];
    chosen: number | null;
    correct: number;
    explanation: string;
    sourceVideoId: string;
    timestampSeconds: number;
  }[];
  reported: Set<string>;
}

/** One of the student's own attempts, with the right answers. Null if it is not theirs. */
export async function attemptReview(attemptId: string): Promise<AttemptReview | null> {
  const supabase = await createClient();
  const [attempt, review, reports] = await Promise.all([
    supabase
      .from("quiz_attempts")
      .select("id, quiz_id, plan_id, section_id, score, total, taken_at")
      .eq("id", attemptId)
      .maybeSingle(),
    supabase.rpc("quiz_attempt_review", { p_attempt: attemptId }),
    supabase.from("question_reports").select("question_id"),
  ]);
  if (attempt.error || review.error || reports.error) {
    throw refused("attemptReview", (attempt.error ?? review.error ?? reports.error)?.code);
  }
  if (!attempt.data) return null;
  const a = attempt.data;
  return {
    attempt: {
      id: a.id,
      quizId: a.quiz_id,
      planId: a.plan_id,
      sectionId: a.section_id,
      score: a.score,
      total: a.total,
      takenAt: a.taken_at,
    },
    questions: review.data.map((q) => ({
      id: q.question_id,
      question: q.question,
      options: Array.isArray(q.options) ? q.options.map(String) : [],
      chosen: q.chosen_index,
      correct: q.correct_index,
      explanation: q.explanation,
      sourceVideoId: q.source_video_id,
      timestampSeconds: q.timestamp_seconds,
    })),
    reported: new Set(reports.data.map((r) => r.question_id)),
  };
}

/** One report per student per question (the database refuses a second with 23505). */
export async function reportQuestion(userId: string, questionId: string, reason: string | null): Promise<"saved" | "already"> {
  const supabase = await createClient();
  const { error } = await supabase.from("question_reports").insert({ user_id: userId, question_id: questionId, reason });
  if (!error) return "saved";
  if (error.code === "23505") return "already";
  throw refused("reportQuestion", error.code);
}

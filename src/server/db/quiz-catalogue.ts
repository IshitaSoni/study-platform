import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import { ServiceKeyMissingError } from "./catalogue";
import type { Database, Json } from "./types";

/**
 * Saves a written quiz. Quizzes are shared by every student on the same playlist section, so
 * students cannot write them; this uses the service role key, here only, and only to call
 * save_quiz, which writes `quizzes` and `questions` in one transaction (a quiz is saved whole
 * or not at all). Callers must have checked that a signed-in student asked for it.
 */

export interface QuestionToSave {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** The videos table row id. */
  sourceVideoId: string;
  timestampSeconds: number;
}

export async function saveQuiz(input: {
  playlistId: string;
  sectionKey: string;
  variant: number;
  sectionName: string;
  model: string;
  questions: QuestionToSave[];
}): Promise<string> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new ServiceKeyMissingError();
  const { url } = supabaseEnv();
  const admin = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const questions: Json = input.questions.map((q) => ({
    question: q.question,
    options: q.options,
    correct_index: q.correctIndex,
    explanation: q.explanation,
    source_video_id: q.sourceVideoId,
    timestamp_seconds: q.timestampSeconds,
  }));
  const { data, error } = await admin.rpc("save_quiz", {
    p_playlist: input.playlistId,
    p_section_key: input.sectionKey,
    p_variant: input.variant,
    p_section_name: input.sectionName,
    p_model: input.model,
    p_questions: questions,
  });
  if (error || !data) {
    // Error code only; never quiz content.
    console.error("[db] save_quiz failed", error?.code ?? "no id");
    throw new Error("Could not save the quiz.");
  }
  return data;
}

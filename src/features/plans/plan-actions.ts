"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getProviderFromEnv, logAiFailure, type LlmProvider } from "@/server/ai";
import { withUsageCaps } from "@/server/ai/usage";
import { getCache } from "@/server/cache";
import { getVerifiedUser } from "@/server/db/auth";
import { dbUsageCounter } from "@/server/db/usage";
import { ServiceKeyMissingError, saveCatalogue } from "@/server/db/catalogue";
import { ActivePlanLimitError, createPlanTree } from "@/server/db/plans";
import { fetchPlaylist, type PlaylistData } from "@/server/youtube/client";
import { MAX_PLAYLIST_VIDEOS } from "./limits";
import { linkErrorMessage, NO_VIDEOS_MESSAGE } from "./link";
import { localToday } from "./local-today";
import { buildPlan, planRows, previewData, type BuiltPlan, type PlanPreviewData } from "./build-plan";
import { SIGNED_OUT_MESSAGE, SetupError, aiFailureMessage, planErrorMessage } from "./messages";
import { proposeSections } from "./propose-sections";
import { planRequestSchema, type PlanRequest } from "./request";
import type { SectionDraft } from "./sections";
import { startGateFor } from "./start-gate-server";

// Nothing in this file may log emails, tokens, API keys or session data.

export type PreviewState =
  | { status: "error"; message: string }
  | {
      status: "ok";
      /** What this preview is for, to send back unchanged when saving. */
      request: PlanRequest & { sections: SectionDraft[] };
      playlist: { id: string; title: string; channelTitle: string; videoCount: number };
      /**
       * Every proposed section, including any the student left out. `videoSeconds` (lengths
       * only, no titles or ids) lets the browser total a choice of sections without asking
       * the server.
       */
      proposed: { name: string; videoCount: number; seconds: number; videoSeconds: number[] }[];
      preview: PlanPreviewData;
      /** Why the sections were split evenly, when the AI call failed. Only on the first preview. */
      aiNote?: string;
    };

export type CreateState = { status: "error"; message: string };

const showSetupDetail = process.env.NODE_ENV !== "production";
const SORRY = "Those choices do not work together. Please start again from the suggestions.";

function aiProvider(): LlmProvider {
  try {
    return withUsageCaps(getProviderFromEnv(), dbUsageCounter);
  } catch (error) {
    // Not set up: sections will be split evenly, and the preview says why.
    logAiFailure(error, "propose-sections");
    return {
      name: "unavailable",
      generate: async () => {
        throw error;
      },
    };
  }
}

type Prepared =
  | { ok: false; message: string }
  | {
      ok: true;
      userId: string;
      request: PlanRequest & { sections: SectionDraft[] };
      playlist: PlaylistData;
      startDate: string;
      built: BuiltPlan;
      aiFailure?: unknown;
    };

/** Everything both actions share: verify, validate, load the playlist, build the plan. */
async function prepare(raw: unknown): Promise<Prepared> {
  const user = await getVerifiedUser();
  if (!user) return { ok: false, message: SIGNED_OUT_MESSAGE };

  // Before any YouTube or AI call: free accounts get one active plan.
  const gate = await startGateFor(user.id);
  if (!gate.allowed) return { ok: false, message: gate.message };

  const parsed = planRequestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const request = parsed.data;

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new SetupError("YOUTUBE_API_KEY is not set");
  // The video limit applies to every plan, so a large playlist cannot be sent here directly.
  const playlist = await fetchPlaylist(request.playlistId, { apiKey, cache: getCache(), maxVideos: MAX_PLAYLIST_VIDEOS });
  if (playlist.videos.length === 0) return { ok: false, message: NO_VIDEOS_MESSAGE };

  let sections = request.sections;
  let namedByAi = request.namedByAi;
  let aiFailure: unknown;
  if (!sections) {
    const proposed = await proposeSections(aiProvider(), request.subject, playlist.videos);
    sections = proposed.sections;
    namedByAi = proposed.namedByAi;
    aiFailure = proposed.failure;
  }

  const startDate = await localToday(user.id);
  const built = buildPlan({
    videos: playlist.videos.map((v) => ({ id: v.id, title: v.title, durationSec: v.durationSec })),
    sections,
    skipped: request.skipped,
    startDate,
    durationDays: request.durationDays,
    dailyMinutes: request.dailyMinutes,
  });
  if (!built.ok) return { ok: false, message: SORRY };

  return {
    ok: true,
    userId: user.id,
    request: { ...request, sections, namedByAi },
    playlist,
    startDate,
    built: built.plan,
    aiFailure,
  };
}

export async function previewPlan(raw: unknown): Promise<PreviewState> {
  try {
    const prepared = await prepare(raw);
    if (!prepared.ok) return { status: "error", message: prepared.message };

    const { request, playlist, built, aiFailure } = prepared;
    const aiMessage = aiFailure === undefined ? null : aiFailureMessage(aiFailure, showSetupDetail);
    const durations = new Map(playlist.videos.map((v) => [v.id, v.durationSec]));
    return {
      status: "ok",
      request,
      playlist: {
        id: playlist.id,
        title: playlist.title,
        channelTitle: playlist.channelTitle,
        videoCount: playlist.videos.length,
      },
      proposed: request.sections.map((s) => ({
        name: s.name,
        videoCount: s.videoIds.length,
        seconds: s.videoIds.reduce((sum, id) => sum + (durations.get(id) ?? 0), 0),
        videoSeconds: s.videoIds.map((id) => durations.get(id) ?? 0),
      })),
      preview: previewData(built),
      ...(aiMessage ? { aiNote: aiMessage } : {}),
    };
  } catch (error) {
    // Includes "too many videos" and "private or not found", worded for the student.
    return { status: "error", message: linkErrorMessage(error, showSetupDetail) };
  }
}

export async function createPlan(raw: unknown): Promise<CreateState> {
  try {
    const prepared = await prepare(raw);
    if (!prepared.ok) return { status: "error", message: prepared.message };
    const { userId, request, playlist, startDate, built } = prepared;

    // Never save a plan that runs past its end date: the student picks an option first.
    if (!built.schedule.fits) {
      return {
        status: "error",
        message: "This plan does not fit your time yet. Choose one of the options above first.",
      };
    }

    // prepare() has already checked the active-plan limit; the database index is the
    // final guarantee if two saves race.
    const entry = await saveCatalogue(playlist);
    const planId = randomUUID();
    const rows = planRows(built, randomUUID);
    await createPlanTree(
      userId,
      {
        plan: {
          id: planId,
          playlist_id: entry.playlistRowId,
          subject: request.subject,
          level: request.level,
          start_date: startDate,
          duration_days: request.durationDays,
          daily_minutes: request.dailyMinutes,
          source: request.source,
        },
        ...rows,
      },
      entry.videoRowIds,
    );
  } catch (error) {
    if (error instanceof ActivePlanLimitError) {
      const user = await getVerifiedUser();
      const gate = user ? await startGateFor(user.id).catch(() => null) : null;
      return { status: "error", message: gate && !gate.allowed ? gate.message : SORRY };
    }
    if (error instanceof ServiceKeyMissingError) {
      return { status: "error", message: planErrorMessage(new SetupError(error.message), showSetupDetail) };
    }
    return { status: "error", message: linkErrorMessage(error, showSetupDetail) };
  }
  // Outside the try block: redirect works by throwing.
  redirect("/dashboard");
}

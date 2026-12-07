"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { toLocalDate } from "@/lib/dates";
import { getProviderFromEnv, type LlmProvider } from "@/server/ai";
import { getUsageLimiter, withDailyCap } from "@/server/ai/usage";
import { getCache } from "@/server/cache";
import { getVerifiedUser } from "@/server/db/auth";
import { ServiceKeyMissingError, saveCatalogue } from "@/server/db/catalogue";
import { ActivePlanLimitError, countActivePlans, createPlanTree } from "@/server/db/plans";
import { getTimezone } from "@/server/db/profiles";
import { fetchPlaylist, type PlaylistData } from "@/server/youtube/client";
import { isValidTimeZone } from "../auth/timezone";
import { buildPlan, planRows, previewData, type BuiltPlan, type PlanPreviewData } from "./build-plan";
import { SIGNED_OUT_MESSAGE, SetupError, planErrorMessage } from "./messages";
import { canStartPlan } from "./limits";
import { proposeSections } from "./propose-sections";
import { planRequestSchema, type PlanRequest } from "./request";
import type { SectionDraft } from "./sections";

// Nothing in this file may log emails, tokens, API keys or session data.

export type PreviewState =
  | { status: "error"; message: string }
  | {
      status: "ok";
      /** What this preview is for, to send back unchanged when saving. */
      request: PlanRequest & { sections: SectionDraft[] };
      playlist: { id: string; title: string; channelTitle: string; videoCount: number };
      /** Every proposed section, including any the student left out. */
      proposed: { name: string; videoCount: number; seconds: number }[];
      preview: PlanPreviewData;
    };

export type CreateState = { status: "error"; message: string };

const showSetupDetail = process.env.NODE_ENV !== "production";
const SORRY = "Those choices do not work together. Please start again from the suggestions.";

async function today(userId: string) {
  const timezone = await getTimezone(userId);
  return toLocalDate(new Date(), timezone && isValidTimeZone(timezone) ? timezone : "UTC");
}

function aiProvider(userId: string): LlmProvider {
  try {
    return withDailyCap(getProviderFromEnv(), getUsageLimiter(), userId);
  } catch {
    // Not set up: sections will be split evenly instead.
    return {
      name: "unavailable",
      generate: async () => {
        throw new Error("AI is not set up");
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
    };

/** Everything both actions share: verify, validate, load the playlist, build the plan. */
async function prepare(raw: unknown): Promise<Prepared> {
  const user = await getVerifiedUser();
  if (!user) return { ok: false, message: SIGNED_OUT_MESSAGE };

  const parsed = planRequestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const request = parsed.data;

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new SetupError("YOUTUBE_API_KEY is not set");
  const playlist = await fetchPlaylist(request.playlistId, { apiKey, cache: getCache() });
  if (playlist.videos.length === 0) {
    return { ok: false, message: "That playlist has no videos we can use. Please choose another." };
  }

  let sections = request.sections;
  let namedByAi = request.namedByAi;
  if (!sections) {
    const proposed = await proposeSections(aiProvider(user.id), request.subject, playlist.videos);
    sections = proposed.sections;
    namedByAi = proposed.namedByAi;
  }

  const startDate = await today(user.id);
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
  };
}

export async function previewPlan(raw: unknown): Promise<PreviewState> {
  try {
    const prepared = await prepare(raw);
    if (!prepared.ok) return { status: "error", message: prepared.message };

    const { request, playlist, built } = prepared;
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
      })),
      preview: previewData(built),
    };
  } catch (error) {
    return { status: "error", message: planErrorMessage(error, showSetupDetail) };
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

    // Friendly message first; the database index is the real guarantee.
    const allowed = canStartPlan("free", await countActivePlans(userId));
    if (!allowed.allowed) return { status: "error", message: allowed.reason };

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
        },
        ...rows,
      },
      entry.videoRowIds,
    );
  } catch (error) {
    if (error instanceof ActivePlanLimitError) {
      const limit = canStartPlan("free", 1);
      return { status: "error", message: limit.allowed ? SORRY : limit.reason };
    }
    if (error instanceof ServiceKeyMissingError) {
      return { status: "error", message: planErrorMessage(new SetupError(error.message), showSetupDetail) };
    }
    return { status: "error", message: planErrorMessage(error, showSetupDetail) };
  }
  // Outside the try block: redirect works by throwing.
  redirect("/dashboard");
}

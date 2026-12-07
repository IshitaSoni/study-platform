"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getVerifiedUser } from "@/server/db/auth";
import {
  PlanStatusRefusedError,
  getPlanDetail,
  listOtherPlans,
  replaceDayGoalsFrom,
  setPlanStatus,
  type PlanDetail,
} from "@/server/db/plans";
import { MAX_DURATION_DAYS, dayGoalRows } from "./build-plan";
import { MAX_PAUSED_PLANS } from "./limits";
import { localToday } from "./local-today";
import { GENERIC_PLAN_MESSAGE, SIGNED_OUT_MESSAGE } from "./messages";
import { planTransition, type PlanAction, type PlanStatus } from "./status";
import { activeDaysUsed, pausedSince, resumeSchedule, type ResumeResult } from "./timeline";

// Nothing in this file may log emails, tokens, note content or session data.

const requestSchema = z.object({
  planId: z.uuid(),
  action: z.enum(["pause", "resume", "finish"]),
});

export type StatusPreview =
  | { status: "error"; message: string }
  | { status: "ok"; action: PlanAction; title: string; lines: string[]; confirmLabel: string };

export type StatusResult = { status: "ok" } | { status: "error"; message: string };

function dateLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The rest of a paused plan from today (see resumeSchedule), from the saved plan. */
function planResume(detail: PlanDetail, today: string): ResumeResult {
  const videos = detail.sections
    .flatMap((s) => s.videos)
    .filter((v) => v.duration_seconds > 0)
    .map((v) => ({ id: v.id, durationSec: v.duration_seconds }));
  const usable = new Set(videos.map((v) => v.id));
  return resumeSchedule({
    schedule: {
      videos,
      sections: detail.sections
        .map((s) => ({ key: s.id, name: s.name, videoIds: s.videos.map((v) => v.id).filter((id) => usable.has(id)) }))
        .filter((s) => s.videoIds.length > 0),
      startDate: detail.plan.start_date,
      durationDays: detail.plan.duration_days,
      dailyMinutes: detail.plan.daily_minutes,
    },
    completedVideoIds: detail.completedVideoIds,
    daysUsed: activeDaysUsed(detail.changes, today),
    today,
    maxDurationDays: MAX_DURATION_DAYS,
  });
}

type Loaded =
  | { ok: false; message: string }
  | {
      ok: true;
      userId: string;
      action: PlanAction;
      detail: PlanDetail;
      today: string;
      otherPaused: number;
      unfinished: number;
      resume: ResumeResult | null;
    };

/** Verify, validate, load the plan and check the rules. Shared by the preview and the change. */
async function load(raw: unknown): Promise<Loaded> {
  const user = await getVerifiedUser();
  if (!user) return { ok: false, message: SIGNED_OUT_MESSAGE };
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "That plan could not be found." };
  const { planId, action } = parsed.data;

  const [detail, others, today] = await Promise.all([
    getPlanDetail(user.id, planId),
    listOtherPlans(user.id, planId),
    localToday(user.id),
  ]);
  if (!detail) return { ok: false, message: "That plan could not be found." };

  const otherPaused = others.filter((p) => p.status === "paused").length;
  const check = planTransition(detail.plan.status as PlanStatus, action, {
    tier: "free",
    otherActivePlans: others.filter((p) => p.status === "active"),
    otherPausedCount: otherPaused,
  });
  if (!check.ok) return { ok: false, message: check.message };

  const allVideos = detail.sections.flatMap((s) => s.videos);
  const unfinished = allVideos.filter((v) => !detail.completedVideoIds.has(v.id)).length;
  const resume = action === "resume" ? planResume(detail, today) : null;
  if (resume && !resume.ok) return { ok: false, message: resume.message };

  return { ok: true, userId: user.id, action, detail, today, otherPaused, unfinished, resume };
}

const videosText = (n: number) => `${n} ${n === 1 ? "video" : "videos"}`;

/** What the confirmation step says before anything changes. */
export async function previewPlanStatus(raw: unknown): Promise<StatusPreview> {
  try {
    const loaded = await load(raw);
    if (!loaded.ok) return { status: "error", message: loaded.message };
    const { action, otherPaused, unfinished, resume } = loaded;

    if (action === "pause") {
      return {
        status: "ok",
        action,
        title: "Pause this plan?",
        lines: [
          "Your schedule stops where it is. Days while the plan is paused never count as missed.",
          "Pausing frees your active plan slot, so you can start or resume another plan.",
          `You can have up to ${MAX_PAUSED_PLANS} paused plans. You have ${otherPaused} now.`,
        ],
        confirmLabel: "Yes, pause",
      };
    }

    if (action === "resume" && resume?.ok) {
      const lines =
        resume.endDate === null
          ? ["Every video in this plan is done. You may want to mark it as finished instead."]
          : [
              `We will rebuild the rest of your schedule from today with the ${videosText(unfinished)} you have not finished.`,
              `The plan will end on ${dateLabel(resume.endDate)}.`,
            ];
      if (resume.extendedBy > 0) {
        lines.push(
          `You were behind when you paused, so the plan will be ${resume.extendedBy} ${resume.extendedBy === 1 ? "day" : "days"} longer than before.`,
        );
      }
      return { status: "ok", action, title: "Resume this plan?", lines, confirmLabel: "Yes, resume" };
    }

    return {
      status: "ok",
      action,
      title: "Mark this plan as finished?",
      lines: [
        "It moves to Completed. You can still open it, with your notes and progress.",
        ...(unfinished > 0
          ? [`You have ${videosText(unfinished)} left. A finished plan cannot be resumed.`]
          : ["A finished plan cannot be resumed."]),
      ],
      confirmLabel: "Yes, mark as finished",
    };
  } catch {
    return { status: "error", message: GENERIC_PLAN_MESSAGE };
  }
}

/** Pause, resume or finish. Everything is checked again here; the preview is never trusted. */
export async function changePlanStatus(raw: unknown): Promise<StatusResult> {
  try {
    const loaded = await load(raw);
    if (!loaded.ok) return { status: "error", message: loaded.message };
    const { userId, action, detail, today, resume } = loaded;

    if (action === "pause") await setPlanStatus(userId, detail.plan.id, "paused");
    if (action === "finish") await setPlanStatus(userId, detail.plan.id, "completed");
    if (action === "resume" && resume?.ok) {
      // Videos are scheduled by catalogue row id, so the rows need no lookup.
      const sectionOfVideo = new Map(detail.sections.flatMap((s) => s.videos.map((v) => [v.id, s.id] as const)));
      const sectionIds = new Map(detail.sections.map((s) => [s.id, s.id] as const));
      const rows = dayGoalRows(resume.schedule.days, sectionOfVideo, sectionIds, randomUUID);
      // Days from the pause on are replaced; days before it stay as they were.
      await replaceDayGoalsFrom(detail.plan.id, pausedSince(detail.changes) ?? today, rows);
      await setPlanStatus(userId, detail.plan.id, "active", resume.durationDays);
    }
    return { status: "ok" };
  } catch (error) {
    if (error instanceof PlanStatusRefusedError) {
      const messages = {
        paused_limit: `You can have up to ${MAX_PAUSED_PLANS} paused plans. Resume or finish one of them first.`,
        active_limit: "You already have an active plan. Finish or pause it to resume this one.",
        not_allowed: "This plan has changed since you opened it. Please reload the page.",
      };
      return { status: "error", message: messages[error.reason] };
    }
    return { status: "error", message: GENERIC_PLAN_MESSAGE };
  }
}

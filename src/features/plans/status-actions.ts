"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { diffDays } from "@/lib/dates";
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
import { MAX_SAVED_PLANS } from "./limits";
import { localToday } from "./local-today";
import { GENERIC_PLAN_MESSAGE, SIGNED_OUT_MESSAGE } from "./messages";
import type { ActivePlanRef } from "./start-gate";
import { planTransition, switchMessage, type PlanAction, type PlanStatus } from "./status";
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
      unfinished: number;
      /** Active plans to pause first when resuming switches plans. */
      pauses: ActivePlanRef[];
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

  const check = planTransition(detail.plan.status as PlanStatus, action, {
    tier: "free",
    otherActivePlans: others.filter((p) => p.status === "active").map(({ id, subject }) => ({ id, subject })),
  });
  if (!check.ok) return { ok: false, message: check.message };

  const allVideos = detail.sections.flatMap((s) => s.videos);
  const unfinished = allVideos.filter((v) => !detail.completedVideoIds.has(v.id)).length;
  const resume = action === "resume" ? planResume(detail, today) : null;
  if (resume && !resume.ok) return { ok: false, message: resume.message };

  return { ok: true, userId: user.id, action, detail, today, unfinished, resume, pauses: check.pauses };
}

const FINISH_WARNING =
  "Finishing is permanent. You won't be able to reopen this plan or watch its videos in the hub on the free plan. Your notes and summary stay available.";

const videosText = (n: number) => `${n} ${n === 1 ? "video" : "videos"}`;

/** What the confirmation step says before anything changes. */
export async function previewPlanStatus(raw: unknown): Promise<StatusPreview> {
  try {
    const loaded = await load(raw);
    if (!loaded.ok) return { status: "error", message: loaded.message };
    const { action, detail, today, unfinished, resume, pauses } = loaded;

    if (action === "pause") {
      return {
        status: "ok",
        action,
        title: "Pause this plan?",
        lines: [
          "Your schedule stops where it is, and your end date moves when you resume.",
          ...(unfinished > 0 ? ["If a whole day passes before you resume, your streak goes back to 0."] : []),
          "Pausing frees your active plan slot, so you can start or resume another plan.",
          `A paused plan still counts towards your ${MAX_SAVED_PLANS} saved plans. Finishing a plan frees a place.`,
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
      const switching = switchMessage(pauses);
      if (switching) lines.unshift(switching, "If a whole day passes before you resume it, its streak goes back to 0.");
      const since = pausedSince(detail.changes);
      if (unfinished > 0 && since && diffDays(since, today) >= 2) {
        lines.push("The pause was longer than a day, so your streak starts again from 0.");
      }
      if (resume.extendedBy > 0) {
        lines.push(
          `You were behind when you paused, so the plan will be ${resume.extendedBy} ${resume.extendedBy === 1 ? "day" : "days"} longer than before.`,
        );
      }
      return {
        status: "ok",
        action,
        title: pauses.length > 0 ? "Switch to this plan?" : "Resume this plan?",
        lines,
        confirmLabel: pauses.length > 0 ? "Yes, switch and resume" : "Yes, resume",
      };
    }

    return {
      status: "ok",
      action,
      title: "Finish this plan?",
      lines: [
        FINISH_WARNING,
        ...(unfinished > 0 ? [`You still have ${videosText(unfinished)} left in this plan.`] : []),
      ],
      confirmLabel: "Yes, finish permanently",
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
    const { userId, action, detail, today, resume, pauses } = loaded;

    if (action === "pause") await setPlanStatus(userId, detail.plan.id, "paused");
    if (action === "finish") await setPlanStatus(userId, detail.plan.id, "completed");
    if (action === "resume" && resume?.ok) {
      // Switching plans: the active plan is paused first, so the one-active-plan index allows this.
      const paused: string[] = [];
      try {
        for (const plan of pauses) {
          await setPlanStatus(userId, plan.id, "paused");
          paused.push(plan.id);
        }
        // Videos are scheduled by catalogue row id, so the rows need no lookup.
        const sectionOfVideo = new Map(detail.sections.flatMap((s) => s.videos.map((v) => [v.id, s.id] as const)));
        const sectionIds = new Map(detail.sections.map((s) => [s.id, s.id] as const));
        const rows = dayGoalRows(resume.schedule.days, sectionOfVideo, sectionIds, randomUUID);
        // Days from the pause on are replaced; days before it stay as they were.
        // With nothing left to schedule, the old days stay, so the planned end does too.
        if (rows.dayGoals.length > 0) {
          await replaceDayGoalsFrom(detail.plan.id, pausedSince(detail.changes) ?? today, rows);
        }
        await setPlanStatus(userId, detail.plan.id, "active", resume.durationDays);
      } catch (error) {
        // Put back the plans paused for the switch; their schedules were not touched.
        for (const id of paused) await setPlanStatus(userId, id, "active").catch(() => undefined);
        throw error;
      }
    }
    return { status: "ok" };
  } catch (error) {
    if (error instanceof PlanStatusRefusedError) {
      const messages = {
        // Another plan became active between the check and the change (one-active-plan index).
        active_limit: "Another plan was started or resumed meanwhile. Please reload the page and try again.",
        not_allowed: "This plan has changed since you opened it. Please reload the page.",
      };
      return { status: "error", message: messages[error.reason] };
    }
    return { status: "error", message: GENERIC_PLAN_MESSAGE };
  }
}

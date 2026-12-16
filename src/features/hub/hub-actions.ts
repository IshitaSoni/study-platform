"use server";

import { z } from "zod";
import { getVerifiedUser } from "@/server/db/auth";
import { ProgressRefusedError, markVideoDone, savePosition } from "@/server/db/progress";
import { GENERIC_PLAN_MESSAGE, SIGNED_OUT_MESSAGE } from "../plans/messages";

// Nothing in this file may log emails, tokens, note content or session data.

/** Longer than any YouTube video the hub plays; anything above is a broken value. */
const MAX_POSITION_SECONDS = 24 * 60 * 60;

const ids = { planId: z.uuid(), videoId: z.uuid() };
const positionSchema = z.object({ ...ids, seconds: z.number().int().min(0).max(MAX_POSITION_SECONDS) });
const completeSchema = z.object(ids);

export type HubResult = { status: "ok" } | { status: "error"; message: string; reload?: boolean };

const NOT_ACTIVE_MESSAGE =
  "This plan is not active any more, so progress cannot be saved. Reload the page to see the plan.";

function failure(error: unknown): HubResult {
  if (error instanceof ProgressRefusedError) {
    if (error.reason === "not_active") return { status: "error", message: NOT_ACTIVE_MESSAGE, reload: true };
    if (error.reason === "not_in_plan") return { status: "error", message: "That video is not part of this plan." };
  }
  return { status: "error", message: GENERIC_PLAN_MESSAGE };
}

/** Saves where the student stopped. The database checks the plan is active and the video is in it. */
export async function saveVideoPosition(raw: unknown): Promise<HubResult> {
  try {
    const user = await getVerifiedUser();
    if (!user) return { status: "error", message: SIGNED_OUT_MESSAGE };
    const parsed = positionSchema.safeParse(raw);
    if (!parsed.success) return { status: "error", message: GENERIC_PLAN_MESSAGE };
    const { planId, videoId, seconds } = parsed.data;
    await savePosition(user.id, planId, videoId, seconds);
    return { status: "ok" };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Marks a video done, from the button or when playback ends. Marking it again changes
 * nothing. Later, the streak calendar records the day here: only when `firstTime` is true,
 * on the day of `completedAt` in the student's timezone.
 */
export async function completeVideo(raw: unknown): Promise<HubResult> {
  try {
    const user = await getVerifiedUser();
    if (!user) return { status: "error", message: SIGNED_OUT_MESSAGE };
    const parsed = completeSchema.safeParse(raw);
    if (!parsed.success) return { status: "error", message: GENERIC_PLAN_MESSAGE };
    const { planId, videoId } = parsed.data;
    await markVideoDone(user.id, planId, videoId);
    // Streak hook (step: streak calendar): if the result's firstTime is true, record the
    // studied day here, server-side, from the database's completedAt.
    return { status: "ok" };
  } catch (error) {
    return failure(error);
  }
}

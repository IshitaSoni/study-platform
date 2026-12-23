import { AiCapError } from "@/server/ai/usage";
import { usageStatus } from "@/server/db/usage";
import { aiCapMessage } from "./messages";

/**
 * Says up front when new plans and quizzes are paused for everyone (the shared daily or
 * monthly AI cap), so a student does not fill in the form first. Shows nothing otherwise,
 * or if the status cannot be read: the server checks again on every call.
 */
export async function AiPausedNotice() {
  const status = await usageStatus().catch(() => null);
  if (!status?.aiPaused) return null;
  return (
    <p role="status" className="rounded-xl border-2 border-dashed p-4 font-medium">
      {aiCapMessage(new AiCapError(status.aiPaused === "month" ? "AI003" : "AI002"))}
    </p>
  );
}

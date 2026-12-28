"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useInitialTimezone } from "@/features/auth/timezone-sync";
import { suggestPlaylistsAction, type SuggestState } from "./actions";
import { ACTIVE_PLAN_NOTICE_ID, ActivePlanNotice } from "./active-plan-notice";
import { dailyTimeFromParts } from "./daily-time";
import { DailyTimeInput } from "./daily-time-input";
import { LEVELS } from "./input";
import type { LinkSummary } from "./link";
import { LINK_PANEL_ID, LinkPanel, type LinkPlanChoice } from "./link-panel";
import { createPlan, previewPlan, type PreviewState } from "./plan-actions";
import { latestOnly, type PlanChoice } from "./choice";
import { PlanPreview } from "./plan-preview";
import { SuggestionList, isPoorSearch } from "./suggestion-list";

const idle: SuggestState = { status: "idle" };

/**
 * `blocked`: the student already has an active plan, so searching is switched off.
 * `needsTimezone`: the profile has no timezone yet, so it is saved before the plan is dated.
 */
export function PlanForm({ blocked = false, needsTimezone = false }: { blocked?: boolean; needsTimezone?: boolean }) {
  const timezoneSaved = useInitialTimezone(needsTimezone);
  const [state, formAction, pending] = useActionState(suggestPlaylistsAction, idle);
  // Controlled, so the values stay in the form after it is submitted.
  const [subject, setSubject] = useState("");
  const [durationDays, setDurationDays] = useState("30");
  // Sent as whole minutes (a hidden field); shown as hours and minutes.
  const [dailyTime, setDailyTime] = useState({ hours: "1", minutes: "30" });
  const dailyOk = dailyTimeFromParts(dailyTime.hours, dailyTime.minutes).ok;
  const [level, setLevel] = useState<string>("beginner");
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [loadingPreview, startPreview] = useTransition();
  const [creating, startCreate] = useTransition();
  const [createError, setCreateError] = useState("");

  const okPreview = preview?.status === "ok" ? preview : null;
  const linkInput = useRef<HTMLInputElement>(null);
  const previewRequests = useRef(latestOnly());

  function focusLink() {
    document.getElementById(LINK_PANEL_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
    linkInput.current?.focus({ preventScroll: true });
  }

  /**
   * "Show my plan" for a pasted playlist. The first press for a playlist lets the server ask
   * the AI for sections (1 call, 2 with its one retry, each counted in Postgres first). Later
   * presses for the same playlist send those sections back, so changing the days or the time
   * a day costs no AI call. If the AI could not name them, a press tries the AI again.
   */
  function showLinkedPlan(summary: LinkSummary, choice: LinkPlanChoice) {
    const earlier =
      okPreview && okPreview.request.source === "link" && okPreview.request.playlistId === summary.playlistId && okPreview.request.namedByAi
        ? { sections: okPreview.request.sections, namedByAi: true }
        : {};
    setChosenId(summary.playlistId);
    showPreview({ ...choice, playlistId: summary.playlistId, source: "link", ...earlier });
  }

  /** The pasted playlist was put aside or a new link is being checked: drop its preview. */
  function resetLinkedPlan() {
    setPreview((current) => (current?.status === "ok" && current.request.source !== "link" ? current : null));
    setCreateError("");
  }

  const highlightLink =
    !pending &&
    ((state.status === "error" && state.pointToLink === true) ||
      (state.status === "ok" && (state.suggestions.length === 0 || isPoorSearch(state.suggestions))) ||
      (state.status === "ok" && state.searchesLeft === 0));

  /**
   * Asks the server for a preview. Only the newest request may update the screen, so a slow
   * older reply cannot bring back an earlier choice. `keepOnError`: an "Update my plan" that
   * fails keeps the current preview and the student's choices, and shows the message there.
   */
  function showPreview(request: Record<string, unknown>, keepOnError = false) {
    setCreateError("");
    const ticket = previewRequests.current.start();
    startPreview(async () => {
      await timezoneSaved();
      const next = await previewPlan(request);
      if (!previewRequests.current.isLatest(ticket)) return;
      if (keepOnError && next.status === "error") {
        setCreateError(next.message);
        return;
      }
      // The AI note comes with the first preview only; keep it while the student adjusts.
      setPreview((previous) =>
        next.status === "ok" && !next.aiNote && previous?.status === "ok" && previous.aiNote
          ? { ...next, aiNote: previous.aiNote }
          : next,
      );
    });
  }

  function choose(playlistId: string) {
    if (state.status !== "ok") return;
    setChosenId(playlistId);
    showPreview({ ...state.input, playlistId });
  }

  /** "Update my plan": the server rebuilds the day-by-day plan for the choice in the browser. No AI call. */
  function update(choice: PlanChoice) {
    if (!okPreview) return;
    showPreview({ ...okPreview.request, ...choice }, true);
  }

  /** "Start this plan" with the choice in the browser; the server builds and checks it again. */
  function confirm(choice: PlanChoice) {
    if (!okPreview) return;
    setCreateError("");
    startCreate(async () => {
      // On success the server redirects to the dashboard; only a failure comes back.
      await timezoneSaved();
      const result = await createPlan({ ...okPreview.request, ...choice });
      if (result) setCreateError(result.message);
    });
  }

  return (
    <div className="grid w-full gap-6">
      <form
        action={formAction}
        onSubmit={() => {
          setPreview(null);
          setChosenId(null);
        }}
        className="grid w-full gap-5 rounded-xl border bg-card p-5 text-left shadow-sm sm:p-6"
      >
        <div className="grid gap-2">
          <Label htmlFor="subject">Subject</Label>
          <Input
            id="subject"
            name="subject"
            placeholder="e.g. Machine Learning"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={100}
            required
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="durationDays">Duration (days)</Label>
            <Input
              id="durationDays"
              name="durationDays"
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              required
            />
          </div>
          <DailyTimeInput idPrefix="search" name="dailyMinutes" hours={dailyTime.hours} minutes={dailyTime.minutes} onChange={setDailyTime} />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="level">Level</Label>
          <select
            id="level"
            name="level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm capitalize outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {LEVELS.map((value) => (
              <option key={value} value={value} className="capitalize">
                {value}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={pending || blocked || !dailyOk}
          aria-describedby={blocked ? ACTIVE_PLAN_NOTICE_ID : undefined}
        >
          {pending ? "Finding playlists…" : "Suggest playlists"}
        </Button>

        <div aria-live="polite" className="min-h-5 text-sm">
          {pending && <p className="text-muted-foreground">Searching YouTube and ranking the results. This can take up to a minute.</p>}
          {!pending && state.status === "error" && state.activePlan !== undefined && (
            <ActivePlanNotice plan={state.activePlan} message={state.message} />
          )}
          {!pending && state.status === "error" && state.activePlan === undefined && (
            <p role="alert" className="text-destructive">
              {state.message}
            </p>
          )}
        </div>
      </form>

      {!pending && state.status === "ok" && (
        <SuggestionList
          input={state.input}
          suggestions={state.suggestions}
          chosenId={chosenId}
          busy={loadingPreview}
          searchesLeft={state.searchesLeft}
          onChoose={choose}
          onPasteLink={focusLink}
        />
      )}

      <LinkPanel
        inputRef={linkInput}
        highlight={highlightLink}
        blocked={blocked}
        busy={loadingPreview}
        onShowPlan={showLinkedPlan}
        onReset={resetLinkedPlan}
      />

      <div aria-live="polite">
        {loadingPreview && (
          <p role="status" className="text-muted-foreground">
            Building your plan…
          </p>
        )}
        {preview?.status === "error" && !loadingPreview && (
          <p role="alert" className="text-destructive">
            {preview.message}
          </p>
        )}
      </div>

      {okPreview && (
        <PlanPreview
          // A different playlist or section list starts with fresh choices.
          key={`${okPreview.playlist.id}:${okPreview.request.sections.map((s) => s.videoIds[0]).join(",")}`}
          state={okPreview}
          busy={loadingPreview}
          creating={creating}
          error={createError}
          onUpdate={update}
          onConfirm={confirm}
        />
      )}
    </div>
  );
}

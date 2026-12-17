/** Autosave timing for notes. Pure. */

/** Wait after the last keystroke before saving. */
export const AUTOSAVE_DELAY_MS = 1_500;

const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000];

/** How long to wait before retry number `attempt` (1, 2, …) after a failed save. */
export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(Math.max(attempt, 1), RETRY_DELAYS_MS.length) - 1];
}

export type SaveState =
  | { kind: "idle" }
  | { kind: "unsaved" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "retrying"; message: string }
  | { kind: "blocked"; message: string };

/** The status line under the editor. */
export function saveStatusText(state: SaveState): string {
  switch (state.kind) {
    case "idle":
      return "";
    case "unsaved":
      return "Unsaved changes";
    case "saving":
      return "Saving…";
    case "saved":
      return "Saved";
    case "retrying":
      return `Could not save. ${state.message.replace(/^Could not save your note\. /, "")}`;
    case "blocked":
      return `Could not save. ${state.message}`;
  }
}

/** Whether leaving the page now would lose text that is not saved yet. */
export function hasUnsavedText(state: SaveState): boolean {
  return state.kind === "unsaved" || state.kind === "saving" || state.kind === "retrying" || state.kind === "blocked";
}

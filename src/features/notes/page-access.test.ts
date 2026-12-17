import { describe, expect, it } from "vitest";
import { FINISHED_NOTES_TEXT, notesPageAccess, PAUSED_NOTES_TEXT } from "./page-access";

describe("notesPageAccess", () => {
  it("links into the hub only for an active plan", () => {
    expect(notesPageAccess("active").hubLinks).toBe(true);
    for (const status of ["paused", "completed", "abandoned"] as const) expect(notesPageAccess(status).hubLinks).toBe(false);
  });

  it("explains why a paused or finished plan's notes have no links", () => {
    expect(notesPageAccess("paused").explanation).toBe(PAUSED_NOTES_TEXT);
    expect(PAUSED_NOTES_TEXT).toContain("Resume this plan to open videos");
    expect(notesPageAccess("completed").explanation).toBe(FINISHED_NOTES_TEXT);
    expect(notesPageAccess("abandoned").explanation).toBe(FINISHED_NOTES_TEXT);
  });
});

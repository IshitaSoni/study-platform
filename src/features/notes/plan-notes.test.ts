import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Who can read and export a plan's notes. The database calls are replaced here: getPlanDetail
 * and listNotes read with the student's own session, so for another student's plan RLS
 * returns no plan and no notes (that part is tested against the real migrations in
 * supabase/tests/plan-rules.test.ts). These tests check that the page loader and the export
 * route turn that into a 404 that leaks nothing, and serve paused and finished plans.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/server/db/auth", () => ({ getVerifiedUser: vi.fn() }));
vi.mock("@/server/db/plans", () => ({ getPlanDetail: vi.fn() }));
vi.mock("@/server/db/notes", () => ({ listNotes: vi.fn() }));
vi.mock("@/features/plans/local-today", () => ({ studentTimeZone: vi.fn(async () => "Asia/Kolkata") }));

const { getVerifiedUser } = await import("@/server/db/auth");
const { getPlanDetail } = await import("@/server/db/plans");
const { listNotes } = await import("@/server/db/notes");
const { loadPlanNotes } = await import("./plan-notes");
const { GET } = await import("@/app/plans/[id]/notes/export/route");

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PLAN = "33333333-3333-4333-8333-333333333333";
const SECRET = "my private note";

const note = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: SECRET }] }] };

function detail(status: string) {
  return {
    plan: { id: PLAN, subject: "Linear Algebra", status },
    sections: [{ id: "s1", name: "Vectors", videos: [{ id: "v1", title: "What is a vector", youtube_video_id: "yt1" }] }],
  };
}

/** As RLS does: the owner sees their plan and notes; anyone else sees nothing. */
function database(status: string) {
  vi.mocked(getPlanDetail).mockImplementation(async (userId) => (userId === OWNER ? detail(status) : null) as never);
  vi.mocked(listNotes).mockImplementation(async (userId) =>
    userId === OWNER ? [{ video_id: "v1", content: note, updated_at: "2026-12-17T20:00:00Z" }] : [],
  );
}

const signIn = (id: string | null) => vi.mocked(getVerifiedUser).mockResolvedValue((id ? { id } : null) as never);
const exportAs = (id: string) => GET({} as never, { params: Promise.resolve({ id }) });

beforeEach(() => vi.clearAllMocks());

describe("another student's notes", () => {
  beforeEach(() => database("active"));

  it("cannot be read: the loader gives null, so the page shows the 404", async () => {
    expect(await loadPlanNotes(OTHER, PLAN)).toBeNull();
  });

  it("cannot be exported: the same 404 as a plan that does not exist, with no note content", async () => {
    signIn(OTHER);
    const theirs = await exportAs(PLAN);
    signIn(OWNER);
    vi.mocked(getPlanDetail).mockResolvedValueOnce(null);
    const missing = await exportAs("44444444-4444-4444-8444-444444444444");
    expect(theirs.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await theirs.text()).toBe(await missing.text());
    expect(theirs.headers.get("Content-Disposition")).toBeNull();
  });

  it("a malformed id gives the same 404 without reaching the database", async () => {
    signIn(OWNER);
    const response = await exportAs("not-an-id");
    expect(response.status).toBe(404);
    expect(getPlanDetail).not.toHaveBeenCalled();
    expect(await loadPlanNotes(OWNER, "../x")).toBeNull();
  });

  it("signed out, the export is refused", async () => {
    signIn(null);
    expect((await exportAs(PLAN)).status).toBe(401);
    expect(getPlanDetail).not.toHaveBeenCalled();
  });
});

describe.each(["active", "paused", "completed"])("the owner's %s plan", (status) => {
  beforeEach(() => database(status));

  it("can be read", async () => {
    const notes = await loadPlanNotes(OWNER, PLAN);
    expect(notes?.plan.status).toBe(status);
    expect(notes?.groups[0].notes[0]).toMatchObject({ videoId: "v1", title: "What is a vector" });
    expect(notes?.timeZone).toBe("Asia/Kolkata");
  });

  it("can be exported as Markdown, not cached", async () => {
    signIn(OWNER);
    const response = await exportAs(PLAN);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="Linear Algebra notes.md"');
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.text();
    expect(body).toContain("# Linear Algebra: notes");
    expect(body).toContain("## Vectors");
    expect(body).toContain(SECRET);
    expect(getPlanDetail).toHaveBeenCalledWith(OWNER, PLAN);
    expect(listNotes).toHaveBeenCalledWith(OWNER, PLAN);
  });
});

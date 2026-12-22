import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { toStreakPlans } from "../../src/features/streaks/history";
import { buildStreaks } from "../../src/features/streaks/streaks";

/**
 * The plan rules in the database, run against the real migrations in an in-memory Postgres
 * (PGlite). Supabase's auth schema and roles are stubbed with the parts the migrations use.
 * Not covered here: two requests racing (PGlite has a single connection); the advisory lock
 * in the guard trigger handles that.
 */

const MIGRATIONS = path.resolve(__dirname, "../migrations");
const STATUS_MIGRATION = "20261209090000_plan_status_changes.sql";
const PLAYLIST = "aaaaaaaa-0000-0000-0000-000000000001";

let db: PGlite;
let counter = 0;
const uuid = (prefix: string) => `${prefix}-0000-0000-0000-${String(++counter).padStart(12, "0")}`;

async function applyMigrations(filter: (file: string) => boolean) {
  const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort().filter(filter);
  for (const file of files) await db.exec(fs.readFileSync(path.join(MIGRATIONS, file), "utf8"));
}

async function newStudent(timezone?: string) {
  const id = uuid("11111111");
  await db.exec(`insert into auth.users (id) values ('${id}')`);
  if (timezone) await db.exec(`update public.profiles set timezone = '${timezone}' where id = '${id}'`);
  return id;
}

const insertPlan = (userId: string, planId: string, status = "active") =>
  `insert into public.plans (id, user_id, playlist_id, subject, level, start_date, duration_days, daily_minutes, status)
   values ('${planId}', '${userId}', '${PLAYLIST}', 'S', 'beginner', '2026-12-01', 30, 60, '${status}')`;
const setStatus = (planId: string, status: string) => `update public.plans set status = '${status}' where id = '${planId}'`;

/** Runs SQL as the signed-in student, the way PostgREST does. */
async function asStudent(userId: string, sql: string) {
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userId}'`);
  try {
    return await db.query<Record<string, unknown>>(sql);
  } finally {
    await db.exec("reset role");
  }
}

/** "ok", or the Postgres error code. */
async function result(userId: string, sql: string) {
  try {
    await asStudent(userId, sql);
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
}

async function planWith(userId: string, status: "active" | "paused" | "completed") {
  const id = uuid("cccccccc");
  expect(await result(userId, insertPlan(userId, id))).toBe("ok");
  if (status !== "active") expect(await result(userId, setStatus(id, status))).toBe("ok");
  return id;
}

const history = async (planId: string) =>
  (
    await db.query<{ status: string; changed_on: string }>(
      `select status, changed_on::text from public.plan_status_changes where plan_id = '${planId}' order by seq`,
    )
  ).rows;

let existingCompleted: string;
let existingOwner: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid());
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `);
  // A completed plan that exists before the status migration, to check the backfill.
  await applyMigrations((f) => f < STATUS_MIGRATION);
  await db.exec(`insert into public.playlists (id, youtube_playlist_id, title) values ('${PLAYLIST}', 'PL1', 'P')`);
  existingOwner = await newStudent();
  existingCompleted = uuid("cccccccc");
  await db.exec(insertPlan(existingOwner, existingCompleted, "completed"));
  await applyMigrations((f) => f >= STATUS_MIGRATION);
}, 60_000);

describe("plan status rules (20261209090000)", () => {
  it("backfills existing plans: an active row, then their current status", async () => {
    expect((await history(existingCompleted)).map((r) => r.status)).toEqual(["active", "completed"]);
  });

  it("refuses a new plan that does not start active (PL002)", async () => {
    const student = await newStudent();
    expect(await result(student, insertPlan(student, uuid("cccccccc"), "paused"))).toBe("PL002");
  });

  it("writes a history row dated in the student's timezone", async () => {
    const student = await newStudent("Asia/Kolkata");
    const plan = await planWith(student, "active");
    const today = (await db.query<{ d: string }>(`select (now() at time zone 'Asia/Kolkata')::date::text d`)).rows[0].d;
    expect(await history(plan)).toEqual([{ status: "active", changed_on: today }]);
  });

  it("does not write history when another column changes", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, `update public.plans set subject = 'T' where id = '${plan}'`)).toBe("ok");
    expect(await history(plan)).toHaveLength(1);
  });

  it("refuses a 4th saved plan (PL001): 1 active + 2 paused", async () => {
    const student = await newStudent();
    await planWith(student, "paused");
    await planWith(student, "paused");
    await planWith(student, "active");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL001");
  });

  it("refuses a 4th saved plan (PL001): 3 paused, none active", async () => {
    const student = await newStudent();
    for (let i = 0; i < 3; i++) await planWith(student, "paused");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL001");
  });

  it("allows a 3rd saved plan, and completed plans do not count", async () => {
    const student = await newStudent();
    await planWith(student, "paused");
    await planWith(student, "paused");
    await planWith(student, "completed");
    await planWith(student, "completed");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("ok");
  });

  it("frees a place when a saved plan is finished", async () => {
    const student = await newStudent();
    const first = await planWith(student, "paused");
    await planWith(student, "paused");
    await planWith(student, "paused");
    expect(await result(student, setStatus(first, "completed"))).toBe("ok");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("ok");
  });

  it("does not limit pausing: all 3 saved plans can be paused", async () => {
    const student = await newStudent();
    await planWith(student, "paused");
    await planWith(student, "paused");
    const active = await planWith(student, "active");
    expect(await result(student, setStatus(active, "paused"))).toBe("ok");
  });

  it("still allows only one active plan (23505, from the unique index)", async () => {
    const student = await newStudent();
    await planWith(student, "active");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("23505");
  });

  it("refuses to resume while another plan is active (23505), then allows it", async () => {
    const student = await newStudent();
    const paused = await planWith(student, "paused");
    const active = await planWith(student, "active");
    expect(await result(student, setStatus(paused, "active"))).toBe("23505");
    expect(await result(student, setStatus(active, "completed"))).toBe("ok");
    expect(await result(student, setStatus(paused, "active"))).toBe("ok");
    expect((await history(paused)).map((r) => r.status)).toEqual(["active", "paused", "active"]);
  });

  it("keeps a completed plan completed, and refuses 'abandoned' (PL002)", async () => {
    const student = await newStudent();
    const done = await planWith(student, "completed");
    expect(await result(student, setStatus(done, "active"))).toBe("PL002");
    expect(await result(student, setStatus(done, "paused"))).toBe("PL002");
    const active = await planWith(student, "active");
    expect(await result(student, setStatus(active, "abandoned"))).toBe("PL002");
  });

  it("lets students read only their own history, and never write or delete it", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(
      await result(student, `insert into public.plan_status_changes (plan_id, status, changed_on) values ('${plan}', 'paused', '2026-01-01')`),
    ).not.toBe("ok");
    await asStudent(student, `delete from public.plan_status_changes where plan_id = '${plan}'`);
    await asStudent(student, `update public.plan_status_changes set changed_on = '2026-01-01' where plan_id = '${plan}'`);
    expect(await history(plan)).toHaveLength(1);
    expect((await history(plan))[0].changed_on).not.toBe("2026-01-01");
    const seen = await asStudent(student, "select distinct plan_id from public.plan_status_changes");
    expect(seen.rows.map((r) => r.plan_id)).toEqual([plan]);
  });

  it("does not let students call the trigger functions", async () => {
    const student = await newStudent();
    expect(await result(student, "select private.plan_status_guard()")).not.toBe("ok");
    expect(await result(student, "select private.plan_status_history()")).not.toBe("ok");
  });

  it("removes a plan's history when the plan is deleted", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "paused");
    await asStudent(student, `delete from public.plans where id = '${plan}'`);
    expect(await history(plan)).toEqual([]);
  });
});

describe("locked plan columns (20261209100000)", () => {
  const update = (planId: string, set: string) => `update public.plans set ${set} where id = '${planId}'`;
  const otherStudent = async () => newStudent();

  it("refuses moving a plan to another student (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, update(plan, `user_id = '${await otherStudent()}'`))).toBe("PL003");
  });

  it("refuses changing the start date (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, update(plan, "start_date = '2026-11-01'"))).toBe("PL003");
  });

  it("refuses changing created_at (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, update(plan, "created_at = now() - interval '1 year'"))).toBe("PL003");
  });

  it("refuses changing the length of an active plan (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, update(plan, "duration_days = 60"))).toBe("PL003");
    expect(await result(student, update(plan, "duration_days = 10"))).toBe("PL003");
  });

  it("refuses changing the length of a paused plan without resuming it (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "paused");
    expect(await result(student, update(plan, "duration_days = 60"))).toBe("PL003");
  });

  it("refuses making a plan longer while pausing or finishing it (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, update(plan, "status = 'paused', duration_days = 60"))).toBe("PL003");
    expect(await result(student, update(plan, "status = 'completed', duration_days = 60"))).toBe("PL003");
  });

  it("refuses making a plan shorter when resuming it (PL003)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "paused");
    expect(await result(student, update(plan, "status = 'active', duration_days = 20"))).toBe("PL003");
  });

  it("allows making a plan longer in the same update that resumes it", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "paused");
    expect(await result(student, update(plan, "status = 'active', duration_days = 45"))).toBe("ok");
    const row = (await db.query<{ status: string; duration_days: number }>(
      `select status, duration_days from public.plans where id = '${plan}'`,
    )).rows[0];
    expect(row).toEqual({ status: "active", duration_days: 45 });
  });

  it("still caps the length at 365 days when resuming (check constraint, 23514)", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "paused");
    expect(await result(student, update(plan, "status = 'active', duration_days = 366"))).toBe("23514");
  });

  it("changes status only through the status rules", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "completed");
    expect(await result(student, update(plan, "status = 'active'"))).toBe("PL002");
  });

  it("leaves subject, level and daily minutes editable", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await result(student, update(plan, "subject = 'New', level = 'advanced', daily_minutes = 90"))).toBe("ok");
  });

  it("does not limit the database owner, so a plan can be fixed by hand", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    await db.exec(update(plan, "start_date = '2026-11-01', duration_days = 40"));
    const row = (await db.query<{ start_date: string; duration_days: number }>(
      `select start_date::text, duration_days from public.plans where id = '${plan}'`,
    )).rows[0];
    expect(row).toEqual({ start_date: "2026-11-01", duration_days: 40 });
  });

  it("does not let students call the lock function", async () => {
    const student = await newStudent();
    expect(await result(student, "select private.plan_columns_lock()")).not.toBe("ok");
  });
});

describe("new plans per 30 days (20261214090000)", () => {
  const records = async (userId: string) =>
    (await db.query<{ plan_id: string }>(`select plan_id from public.plan_creations where user_id = '${userId}' order by id`)).rows;
  /** Five plans, all finished, so the saved-plan cap is not in the way. */
  const fiveFinished = async (userId: string) => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await planWith(userId, "completed"));
    return ids;
  };
  /** Moves a record back in time, as the owner (students cannot). */
  const age = (planId: string, days: number) =>
    db.exec(`update public.plan_creations set created_at = now() - interval '${days} days' where plan_id = '${planId}'`);

  it("records existing plans from when they were created", async () => {
    expect((await records(existingOwner)).map((r) => r.plan_id)).toEqual([existingCompleted]);
  });

  it("records each new plan", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "active");
    expect(await records(student)).toEqual([{ plan_id: plan }]);
  });

  it("refuses a 6th plan in 30 days (PL004), finished plans included", async () => {
    const student = await newStudent();
    await fiveFinished(student);
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL004");
    expect(await records(student)).toHaveLength(5);
  });

  it("counts plans of every status: 2 finished, 2 paused, 1 active", async () => {
    const student = await newStudent();
    await planWith(student, "completed");
    await planWith(student, "completed");
    await planWith(student, "paused");
    const lastPaused = await planWith(student, "paused");
    const active = await planWith(student, "active");
    expect(await result(student, setStatus(active, "completed"))).toBe("ok");
    expect(await result(student, setStatus(lastPaused, "completed"))).toBe("ok");
    // Only 1 saved plan now, but 5 created in 30 days.
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL004");
  });

  it("still counts plans the student has deleted", async () => {
    const student = await newStudent();
    for (const plan of await fiveFinished(student)) {
      await asStudent(student, `delete from public.plans where id = '${plan}'`);
    }
    expect((await asStudent(student, "select count(*)::int c from public.plans")).rows[0].c).toBe(0);
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL004");
  });

  it("allows a plan again once the oldest is 30 days old", async () => {
    const student = await newStudent();
    const [oldest] = await fiveFinished(student);
    await age(oldest, 29);
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL004");
    await age(oldest, 30);
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("ok");
  });

  it("names this limit before the saved-plan cap (PL004, not PL001)", async () => {
    const student = await newStudent();
    await planWith(student, "completed");
    await planWith(student, "completed");
    for (let i = 0; i < 3; i++) await planWith(student, "paused");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("PL004");
  });

  it("does not record a plan that was refused", async () => {
    const student = await newStudent();
    await planWith(student, "active");
    expect(await result(student, insertPlan(student, uuid("cccccccc")))).toBe("23505");
    expect(await result(student, insertPlan(student, uuid("cccccccc"), "paused"))).toBe("PL002");
    expect(await records(student)).toHaveLength(1);
  });

  it("counts each student separately", async () => {
    const busy = await newStudent();
    await fiveFinished(busy);
    const other = await newStudent();
    expect(await result(other, insertPlan(other, uuid("cccccccc")))).toBe("ok");
  });

  it("lets students read only their own records, and never write, change or delete them", async () => {
    const student = await newStudent();
    const plan = await planWith(student, "completed");
    expect(
      await result(student, `insert into public.plan_creations (user_id, plan_id) values ('${student}', '${uuid("cccccccc")}')`),
    ).not.toBe("ok");
    await asStudent(student, `delete from public.plan_creations where plan_id = '${plan}'`);
    await asStudent(student, `update public.plan_creations set created_at = now() - interval '1 year' where plan_id = '${plan}'`);
    const row = (await db.query<{ recent: boolean }>(
      `select created_at > now() - interval '1 day' recent from public.plan_creations where plan_id = '${plan}'`,
    )).rows;
    expect(row).toEqual([{ recent: true }]);
    const seen = await asStudent(student, "select distinct user_id from public.plan_creations");
    expect(seen.rows.map((r) => r.user_id)).toEqual([student]);
  });

  it("removes the records with the student's account", async () => {
    const student = await newStudent();
    await planWith(student, "completed");
    await db.exec(`delete from auth.users where id = '${student}'`);
    expect(await records(student)).toEqual([]);
  });
});

describe("progress rules (20261215090000)", () => {
  /** An active plan with one section holding one video, plus a video that is not in it. */
  async function planWithVideo(student: string) {
    const plan = await planWith(student, "active");
    const section = uuid("dddddddd");
    const video = uuid("eeeeeeee");
    const outside = uuid("eeeeeeee");
    await db.exec(`
      insert into public.videos (id, playlist_id, youtube_video_id, title, duration_seconds, position)
        values ('${video}', '${PLAYLIST}', 'v${counter}a', 'V', 600, ${counter * 2}),
               ('${outside}', '${PLAYLIST}', 'v${counter}b', 'W', 600, ${counter * 2 + 1});
      insert into public.sections (id, plan_id, name, position) values ('${section}', '${plan}', 'S1', 0);
      insert into public.section_videos (section_id, video_id, position) values ('${section}', '${video}', 0);
    `);
    return { plan, video, outside };
  }

  const upsert = (student: string, plan: string, video: string, set: string) =>
    `insert into public.progress (user_id, video_id, plan_id, ${set.split("=")[0].trim()})
     values ('${student}', '${video}', '${plan}', ${set.split("=")[1].trim()})
     on conflict (user_id, video_id, plan_id) do update set ${set}`;
  const done = (student: string, plan: string, video: string) => upsert(student, plan, video, "completed_at = now()");

  const rows = async (plan: string) =>
    (
      await db.query<{ position_seconds: number; completed_at: string | null }>(
        `select position_seconds, completed_at::text from public.progress where plan_id = '${plan}'`,
      )
    ).rows;

  it("saves the playback position and updates it", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, upsert(student, plan, video, "position_seconds = 120"))).toBe("ok");
    expect(await result(student, upsert(student, plan, video, "position_seconds = 245"))).toBe("ok");
    expect((await rows(plan)).map((r) => r.position_seconds)).toEqual([245]);
  });

  it("refuses a negative position", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, upsert(student, plan, video, "position_seconds = -1"))).toBe("23514");
  });

  it("marking done twice keeps one row and the first completion time", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, done(student, plan, video))).toBe("ok");
    const first = (await rows(plan))[0].completed_at;
    expect(await result(student, done(student, plan, video))).toBe("ok");
    expect(await rows(plan)).toEqual([{ position_seconds: 0, completed_at: first }]);
  });

  it("ignores a completion time sent by the student (no backdating)", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    const sql = upsert(student, plan, video, "completed_at = '2020-01-01T00:00:00Z'");
    expect(await result(student, sql)).toBe("ok");
    expect((await rows(plan))[0].completed_at?.startsWith("2020")).toBe(false);
  });

  it("refuses progress for a video that is not in the plan (PL006)", async () => {
    const student = await newStudent();
    const { plan, outside } = await planWithVideo(student);
    expect(await result(student, done(student, plan, outside))).toBe("PL006");
  });

  for (const status of ["paused", "completed"] as const) {
    it(`refuses new progress, changes and deletes on a ${status} plan (PL005), but keeps it readable`, async () => {
      const student = await newStudent();
      const { plan, video } = await planWithVideo(student);
      expect(await result(student, upsert(student, plan, video, "position_seconds = 60"))).toBe("ok");
      expect(await result(student, setStatus(plan, status))).toBe("ok");

      expect(await result(student, done(student, plan, video))).toBe("PL005");
      const update = `update public.progress set position_seconds = 90 where plan_id = '${plan}'`;
      expect(await result(student, update)).toBe("PL005");
      expect(await result(student, `delete from public.progress where plan_id = '${plan}'`)).toBe("PL005");

      const read = await asStudent(student, `select position_seconds from public.progress where plan_id = '${plan}'`);
      expect(read.rows).toEqual([{ position_seconds: 60 }]);
    });
  }

  it("allows progress again after the plan is resumed", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, setStatus(plan, "paused"))).toBe("ok");
    expect(await result(student, setStatus(plan, "active"))).toBe("ok");
    expect(await result(student, done(student, plan, video))).toBe("ok");
  });

  it("one student cannot read another student's progress", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const { plan, video } = await planWithVideo(owner);
    expect(await result(owner, done(owner, plan, video))).toBe("ok");
    const read = await asStudent(other, `select * from public.progress where plan_id = '${plan}'`);
    expect(read.rows).toEqual([]);
  });

  it("one student cannot write progress on another student's plan, as either student", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const { plan, video } = await planWithVideo(owner);
    // The other student cannot see the plan, so the trigger refuses first (PL005); without
    // it the policy would (42501). Either way nothing is written.
    const refused = ["PL005", "42501"];
    // As themselves, on the owner's plan.
    expect(refused).toContain(await result(other, done(other, plan, video)));
    // Pretending to be the owner.
    expect(refused).toContain(await result(other, done(owner, plan, video)));
    expect(await rows(plan)).toEqual([]);
  });

  it("one student cannot change or delete another student's progress", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const { plan, video } = await planWithVideo(owner);
    expect(await result(owner, upsert(owner, plan, video, "position_seconds = 30"))).toBe("ok");
    await asStudent(other, `update public.progress set position_seconds = 999 where plan_id = '${plan}'`);
    await asStudent(other, `delete from public.progress where plan_id = '${plan}'`);
    expect((await rows(plan)).map((r) => r.position_seconds)).toEqual([30]);
  });

  for (const status of ["active", "paused", "completed"] as const) {
    it(`deleting a ${status} plan still removes its progress (the cascade is not blocked)`, async () => {
      const student = await newStudent();
      const { plan, video } = await planWithVideo(student);
      expect(await result(student, done(student, plan, video))).toBe("ok");
      if (status !== "active") expect(await result(student, setStatus(plan, status))).toBe("ok");
      expect(await result(student, `delete from public.plans where id = '${plan}'`)).toBe("ok");
      expect(await rows(plan)).toEqual([]);
    });
  }

  it("deleting the account removes the student's progress", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, done(student, plan, video))).toBe("ok");
    await db.exec(`delete from auth.users where id = '${student}'`);
    expect(await rows(plan)).toEqual([]);
  });

  it("progress cannot be moved to another video", async () => {
    const student = await newStudent();
    const { plan, video, outside } = await planWithVideo(student);
    expect(await result(student, done(student, plan, video))).toBe("ok");
    const move = `update public.progress set video_id = '${outside}' where plan_id = '${plan}'`;
    expect(await result(student, move)).not.toBe("ok");
  });
});

describe("notes rules (20261217090000)", () => {
  async function planWithVideo(student: string) {
    const plan = await planWith(student, "active");
    const section = uuid("dddddddd");
    const video = uuid("eeeeeeee");
    const outside = uuid("eeeeeeee");
    await db.exec(`
      insert into public.videos (id, playlist_id, youtube_video_id, title, duration_seconds, position)
        values ('${video}', '${PLAYLIST}', 'n${counter}a', 'V', 600, ${counter * 2}),
               ('${outside}', '${PLAYLIST}', 'n${counter}b', 'W', 600, ${counter * 2 + 1});
      insert into public.sections (id, plan_id, name, position) values ('${section}', '${plan}', 'S1', 0);
      insert into public.section_videos (section_id, video_id, position) values ('${section}', '${video}', 0);
    `);
    return { plan, video, outside };
  }

  const NOTE = `'{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"hi"}]}]}'::jsonb`;
  const save = (student: string, plan: string, video: string, content = NOTE) =>
    `insert into public.notes (user_id, video_id, plan_id, content) values ('${student}', '${video}', '${plan}', ${content})
     on conflict (user_id, video_id, plan_id) do update set content = excluded.content`;
  const contents = async (plan: string) =>
    (await db.query<{ content: unknown }>(`select content from public.notes where plan_id = '${plan}'`)).rows;

  it("saves and updates a note on an active plan, one row per video", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, save(student, plan, video))).toBe("ok");
    expect(await result(student, save(student, plan, video, `'{"type":"doc","content":[]}'::jsonb`))).toBe("ok");
    expect(await contents(plan)).toEqual([{ content: { type: "doc", content: [] } }]);
  });

  it("refuses a note for a video that is not in the plan (PL006)", async () => {
    const student = await newStudent();
    const { plan, outside } = await planWithVideo(student);
    expect(await result(student, save(student, plan, outside))).toBe("PL006");
  });

  it("refuses a note over the size limit", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    const big = `jsonb_build_object('type', 'doc', 'text', repeat('a', 200001))`;
    expect(await result(student, save(student, plan, video, big))).toBe("23514");
  });

  for (const status of ["paused", "completed"] as const) {
    it(`a ${status} plan's notes are read-only but readable, and can still be deleted`, async () => {
      const student = await newStudent();
      const { plan, video } = await planWithVideo(student);
      expect(await result(student, save(student, plan, video))).toBe("ok");
      expect(await result(student, setStatus(plan, status))).toBe("ok");

      expect(await result(student, save(student, plan, video))).toBe("PL005");
      const update = `update public.notes set content = '{"type":"doc","content":[]}' where plan_id = '${plan}'`;
      expect(await result(student, update)).toBe("PL005");
      const read = await asStudent(student, `select content->>'type' as type from public.notes where plan_id = '${plan}'`);
      expect(read.rows).toEqual([{ type: "doc" }]);

      expect(await result(student, `delete from public.notes where plan_id = '${plan}'`)).toBe("ok");
      expect(await contents(plan)).toEqual([]);
    });
  }

  // The notes page and the Markdown export read exactly these, with the student's session.
  const notesPageReads = (plan: string) => [
    `select id, subject, status from public.plans where id = '${plan}'`,
    `select s.name, sv.video_id from public.sections s join public.section_videos sv on sv.section_id = s.id where s.plan_id = '${plan}'`,
    `select video_id, content->>'type' as type, updated_at from public.notes where plan_id = '${plan}'`,
  ];

  it("another student gets nothing the notes page or export reads (so the app gives a 404)", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const { plan, video } = await planWithVideo(owner);
    expect(await result(owner, save(owner, plan, video))).toBe("ok");
    for (const status of ["active", "paused", "completed"] as const) {
      if (status !== "active") expect(await result(owner, setStatus(plan, status))).toBe("ok");
      for (const query of notesPageReads(plan)) expect((await asStudent(other, query)).rows).toEqual([]);
    }
  });

  for (const status of ["paused", "completed"] as const) {
    it(`the owner can still read everything the notes page and export need on a ${status} plan`, async () => {
      const student = await newStudent();
      const { plan, video } = await planWithVideo(student);
      expect(await result(student, save(student, plan, video))).toBe("ok");
      expect(await result(student, setStatus(plan, status))).toBe("ok");
      const results = [];
      for (const query of notesPageReads(plan)) results.push(await asStudent(student, query));
      const [plans, sections, notes] = results;
      expect(plans.rows).toMatchObject([{ id: plan, status }]);
      expect(sections.rows.length).toBeGreaterThan(0);
      expect(notes.rows).toMatchObject([{ video_id: video, type: "doc" }]);
      expect(notes.rows[0].updated_at).toBeTruthy();
    });
  }

  it("one student cannot read, write, change or delete another student's notes", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const { plan, video } = await planWithVideo(owner);
    expect(await result(owner, save(owner, plan, video))).toBe("ok");

    expect((await asStudent(other, `select * from public.notes where plan_id = '${plan}'`)).rows).toEqual([]);
    expect(["PL005", "42501"]).toContain(await result(other, save(other, plan, video)));
    expect(["PL005", "42501"]).toContain(await result(other, save(owner, plan, video)));
    await asStudent(other, `update public.notes set content = '{}' where plan_id = '${plan}'`);
    await asStudent(other, `delete from public.notes where plan_id = '${plan}'`);
    expect(await contents(plan)).toHaveLength(1);
    expect((await contents(plan))[0].content).toMatchObject({ type: "doc" });
  });

  it("a note cannot be moved to another video", async () => {
    const student = await newStudent();
    const { plan, video, outside } = await planWithVideo(student);
    expect(await result(student, save(student, plan, video))).toBe("ok");
    expect(await result(student, `update public.notes set video_id = '${outside}' where plan_id = '${plan}'`)).toBe("PL003");
  });

  /** The note's owner, plan, video and content, to check a refused move changed nothing. */
  const noteRow = async (plan: string) =>
    (
      await db.query<Record<string, unknown>>(
        `select user_id, plan_id, video_id, content from public.notes where plan_id = '${plan}'`,
      )
    ).rows;

  it("a note cannot be moved to another plan (PL003), and stays unchanged", async () => {
    const student = await newStudent();
    // The student's other plan is paused, since only one plan can be active.
    const otherPlan = await planWith(student, "paused");
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, save(student, plan, video))).toBe("ok");
    const before = await noteRow(plan);

    const move = `update public.notes set plan_id = '${otherPlan}' where plan_id = '${plan}'`;
    expect(await result(student, move)).toBe("PL003");
    expect(await noteRow(plan)).toEqual(before);
    expect(await noteRow(otherPlan)).toEqual([]);
  });

  it("a note cannot be given to another student, and stays unchanged", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const { plan, video } = await planWithVideo(owner);
    expect(await result(owner, save(owner, plan, video))).toBe("ok");
    const before = await noteRow(plan);

    // The trigger refuses the move (PL003) before row-level security would (42501).
    const move = `update public.notes set user_id = '${other}' where plan_id = '${plan}'`;
    expect(["PL003", "42501"]).toContain(await result(owner, move));
    expect(await noteRow(plan)).toEqual(before);
    expect((await asStudent(other, "select * from public.notes")).rows).toEqual([]);
  });

  it("deleting the plan still removes its notes", async () => {
    const student = await newStudent();
    const { plan, video } = await planWithVideo(student);
    expect(await result(student, save(student, plan, video))).toBe("ok");
    expect(await result(student, setStatus(plan, "completed"))).toBe("ok");
    expect(await result(student, `delete from public.plans where id = '${plan}'`)).toBe("ok");
    expect(await contents(plan)).toEqual([]);
  });
});

describe("streak rules (20261219090000)", () => {
  /** An active plan with `count` videos in one section. */
  async function planWithVideos(student: string, count: number) {
    const plan = await planWith(student, "active");
    const section = uuid("dddddddd");
    await db.exec(`insert into public.sections (id, plan_id, name, position) values ('${section}', '${plan}', 'S1', 0)`);
    const videos: string[] = [];
    for (let i = 0; i < count; i++) {
      const video = uuid("eeeeeeee");
      videos.push(video);
      await db.exec(`
        insert into public.videos (id, playlist_id, youtube_video_id, title, duration_seconds, position)
          values ('${video}', '${PLAYLIST}', 's${counter}', 'V', 600, ${10_000 + counter});
        insert into public.section_videos (section_id, video_id, position) values ('${section}', '${video}', ${i});
      `);
    }
    return { plan, videos };
  }

  const mark = (student: string, plan: string, video: string, day = "'2020-01-01'") =>
    `insert into public.progress (user_id, video_id, plan_id, completed_at, completed_on)
     values ('${student}', '${video}', '${plan}', '2020-01-01T00:00:00Z', ${day})
     on conflict (user_id, video_id, plan_id) do update set completed_at = excluded.completed_at, completed_on = excluded.completed_on`;
  const value = async (sql: string) => (await db.query<{ v: unknown }>(sql)).rows[0]?.v;
  const completedOn = (plan: string) => value(`select completed_on::text v from public.progress where plan_id = '${plan}'`);

  it("progress_stamp_day runs after progress_guard: the day matches completed_at in the student's timezone", async () => {
    // Two zones 25 hours apart, so at any moment at least one is on a different date from UTC.
    for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      const student = await newStudent(zone);
      const { plan, videos } = await planWithVideos(student, 1);
      // The student sends a 2020 time and date; the guard replaces the time, then the day is taken from it.
      expect(await result(student, mark(student, plan, videos[0]))).toBe("ok");
      const row = (
        await db.query<{ same: boolean; fresh: boolean }>(
          `select completed_on = (completed_at at time zone '${zone}')::date same,
                  completed_at > now() - interval '1 minute' fresh
           from public.progress where plan_id = '${plan}'`,
        )
      ).rows[0];
      expect(row).toEqual({ same: true, fresh: true });
    }
    // Postgres runs triggers of one kind in name order.
    const names = (
      await db.query<{ tgname: string }>(
        `select tgname from pg_trigger where tgrelid = 'public.progress'::regclass and not tgisinternal order by tgname`,
      )
    ).rows.map((r) => r.tgname);
    expect(names.indexOf("progress_stamp_day")).toBeGreaterThan(names.indexOf("progress_guard"));
  });

  it("uses the local date of a late-night moment, across a month boundary and daylight saving", async () => {
    const day = async (zone: string, at: string) =>
      value(`select private.local_date('${at}', '${await newStudent(zone)}')::text v`);
    expect(await day("Asia/Kolkata", "2026-11-30T18:29:00Z")).toBe("2026-11-30");
    expect(await day("Asia/Kolkata", "2026-11-30T18:30:00Z")).toBe("2026-12-01");
    // New York leaves daylight saving on 1 November 2026: midnight is 04:00Z, then 05:00Z.
    expect(await day("America/New_York", "2026-11-01T03:59:00Z")).toBe("2026-10-31");
    expect(await day("America/New_York", "2026-11-02T04:59:00Z")).toBe("2026-11-01");
    expect(await day("America/New_York", "2026-11-02T05:00:00Z")).toBe("2026-11-02");
  });

  it("counts in UTC when the timezone is not a real zone name", async () => {
    const student = await newStudent("X+150");
    expect(await value(`select private.local_date('2026-12-10T12:00:00Z', '${student}')::text v`)).toBe("2026-12-10");
  });

  it("keeps the first day: a forged update, un-marking and marking again do not change it", async () => {
    const student = await newStudent();
    const { plan, videos } = await planWithVideos(student, 1);
    await db.exec(`insert into public.progress (user_id, video_id, plan_id, completed_at)
      values ('${student}', '${videos[0]}', '${plan}', '2026-12-10T10:00:00Z')`);
    expect(await completedOn(plan)).toBe("2026-12-10");
    const where = `where plan_id = '${plan}'`;
    expect(await result(student, `update public.progress set completed_on = '2026-12-01' ${where}`)).toBe("ok");
    expect(await completedOn(plan)).toBe("2026-12-10");
    expect(await result(student, `update public.progress set completed_at = null, completed_on = null ${where}`)).toBe("ok");
    expect(await result(student, `update public.progress set completed_at = now(), completed_on = '2026-12-25' ${where}`)).toBe("ok");
    expect(await completedOn(plan)).toBe("2026-12-10");
  });

  it("sets no day for a video that is only opened", async () => {
    const student = await newStudent();
    const { plan, videos } = await planWithVideos(student, 1);
    expect(
      await result(
        student,
        `insert into public.progress (user_id, video_id, plan_id, position_seconds, completed_on)
         values ('${student}', '${videos[0]}', '${plan}', 5, '2026-12-01')`,
      ),
    ).toBe("ok");
    expect(await completedOn(plan)).toBeNull();
  });

  it("students can only read their own streak_days, and never write them", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    await db.exec(`insert into public.streak_days (user_id, day, activity) values ('${owner}', '2026-12-01', 'video')`);
    const add = (activity: string) =>
      `insert into public.streak_days (user_id, day, activity) values ('${owner}', '2026-12-02', '${activity}')`;
    for (const student of [owner, other]) {
      for (const activity of ["video", "rest", "freeze"]) expect(await result(student, add(activity))).toBe("42501");
      expect(await result(student, "update public.streak_days set day = day + 1")).toBe("42501");
      expect(await result(student, "delete from public.streak_days")).toBe("42501");
    }
    expect((await asStudent(owner, "select day::text from public.streak_days")).rows).toEqual([{ day: "2026-12-01" }]);
    expect((await asStudent(other, "select day from public.streak_days")).rows).toEqual([]);
  });

  type Status = "active" | "paused" | "completed";
  const dec = (day: number) => `2026-12-${String(day).padStart(2, "0")}`;

  /** Gives a plan a past: its status history, and one video completed at noon UTC on each day. */
  async function setPast(student: string, plan: string, videos: string[], changes: [Status, string][], studied: string[]) {
    await db.exec(`delete from public.plan_status_changes where plan_id = '${plan}'`);
    for (const [status, day] of changes) {
      await db.exec(`insert into public.plan_status_changes (plan_id, status, changed_on) values ('${plan}', '${status}', '${day}')`);
    }
    for (const [i, day] of studied.entries()) {
      await db.exec(`insert into public.progress (user_id, video_id, plan_id, completed_at)
        values ('${student}', '${videos[i]}', '${plan}', '${day}T12:00:00Z')`);
    }
  }

  /** The student's streaks, from the rows their own session can read. */
  async function streaksFor(student: string, today: string) {
    const read = async <T>(sql: string) => (await asStudent(student, sql)).rows as T[];
    return buildStreaks(
      toStreakPlans({
        plans: await read(`select p.id, p.subject, p.status, (select count(*)::int from public.sections s
          join public.section_videos sv on sv.section_id = s.id where s.plan_id = p.id) as "videoCount" from public.plans p`),
        changes: await read(`select plan_id as "planId", status, changed_on::text as "changedOn"
          from public.plan_status_changes order by seq`),
        completed: await read(`select plan_id as "planId", completed_on::text as day
          from public.progress where completed_at is not null`),
      }),
      today,
    );
  }

  const firstWeek = [7, 8, 9, 10, 11, 12, 13].map(dec);

  it("the example: 7 days studied, rest day, freeze, then a skip breaks the streak", async () => {
    const student = await newStudent();
    const { plan, videos } = await planWithVideos(student, 10);
    await setPast(student, plan, videos, [["active", dec(7)]], firstWeek);
    const at = async (day: number) => (await streaksFor(student, dec(day))).plans.get(plan)!;
    expect((await at(16)).current).toBe(9);
    const broken = await at(17);
    expect(broken).toMatchObject({ current: 0, best: 9 });
    expect([14, 15, 16].map((d) => broken.days.get(dec(d)))).toEqual(["rest", "freeze", "missed"]);
  });

  it("the example with a pause on days 10 and 11: the streak is 0 on day 12", async () => {
    const student = await newStudent();
    const { plan, videos } = await planWithVideos(student, 10);
    await setPast(student, plan, videos, [["active", dec(7)], ["paused", dec(16)], ["active", dec(18)]], firstWeek);
    expect((await streaksFor(student, dec(18))).plans.get(plan)).toMatchObject({ current: 0, best: 9, awayDays: 2 });
  });

  it("pausing and resuming today, through the status rules, keeps the streak", async () => {
    const student = await newStudent();
    const { plan, videos } = await planWithVideos(student, 2);
    expect(await result(student, mark(student, plan, videos[0]))).toBe("ok");
    expect(await result(student, setStatus(plan, "paused"))).toBe("ok");
    expect(await result(student, setStatus(plan, "active"))).toBe("ok");
    const today = String(await completedOn(plan));
    expect((await streaksFor(student, today)).plans.get(plan)).toMatchObject({ current: 1, awayDays: 0 });
  });

  it("switching plans shares the weekly rest day, and another student sees none of it", async () => {
    const student = await newStudent();
    const a = await planWithVideos(student, 5);
    expect(await result(student, setStatus(a.plan, "paused"))).toBe("ok");
    const b = await planWithVideos(student, 5);
    await setPast(student, b.plan, b.videos, [["active", dec(9)]], [dec(9)]);
    await db.exec(`delete from public.progress where plan_id = '${a.plan}'`);
    await setPast(student, a.plan, a.videos, [["active", dec(7)], ["paused", dec(9)]], [dec(7), dec(9)]);
    const streaks = await streaksFor(student, dec(12));
    expect(streaks.plans.get(a.plan)!.days.get(dec(8))).toBe("rest");
    expect([10, 11].map((d) => streaks.plans.get(b.plan)!.days.get(dec(d)))).toEqual(["freeze", "missed"]);
    expect(streaks.totalDaysStudied).toBe(2);

    const other = await streaksFor(await newStudent(), dec(12));
    expect(other).toMatchObject({ bestStreak: 0, totalDaysStudied: 0 });
    expect(other.plans.size).toBe(0);
  });

  it("a finished plan keeps its streak, and its days stay in the totals", async () => {
    const student = await newStudent();
    const { plan, videos } = await planWithVideos(student, 3);
    await setPast(student, plan, videos, [["active", dec(7)]], [7, 8, 9].map(dec));
    expect((await streaksFor(student, dec(20))).plans.get(plan)!.current).toBe(3);
    expect(await result(student, setStatus(plan, "completed"))).toBe("ok");
    expect(await streaksFor(student, dec(20))).toMatchObject({ bestStreak: 3, totalDaysStudied: 3 });
  });
});

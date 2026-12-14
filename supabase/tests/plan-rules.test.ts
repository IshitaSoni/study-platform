import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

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
  await db.exec("grant all on all tables in schema public to anon, authenticated;");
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
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid());
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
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

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sectionKey } from "../../src/features/quizzes/section-key";

/**
 * The quiz, usage-cap and search-cache rules (20261222090000_quiz_rules.sql), run against the
 * real migrations in an in-memory Postgres (PGlite). Supabase's auth schema and roles are
 * stubbed with the parts the migrations use. Two requests racing is not covered here (PGlite
 * has one connection); the advisory locks handle that.
 */

const MIGRATIONS = path.resolve(__dirname, "../migrations");

let db: PGlite;
let counter = 0;
const uuid = (prefix: string) => `${prefix}-0000-0000-0000-${String(++counter).padStart(12, "0")}`;

type Row = Record<string, unknown>;

async function as(role: "authenticated" | "anon" | "service_role", userId: string | null, sql: string) {
  await db.exec(`set role ${role}; set request.jwt.claim.sub = '${userId ?? ""}'`);
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const asStudent = (userId: string, sql: string) => as("authenticated", userId, sql);
const asService = (sql: string) => as("service_role", null, sql);

/** "ok", or the Postgres error code. */
async function code(run: Promise<unknown>) {
  try {
    await run;
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
}

async function newStudent() {
  const id = uuid("11111111");
  await db.exec(`insert into auth.users (id) values ('${id}')`);
  return id;
}

interface World {
  student: string;
  playlist: string;
  plan: string;
  section: string;
  videos: string[];
  key: string;
}

/** A student with an active plan on a fresh playlist, one section of two videos. */
async function world(): Promise<World> {
  const student = await newStudent();
  const playlist = uuid("aaaaaaaa");
  const plan = uuid("cccccccc");
  const section = uuid("dddddddd");
  const videos = [uuid("bbbbbbbb"), uuid("bbbbbbbb")];
  const ytIds = videos.map((v) => `yt-${v.slice(-6)}`);
  await db.exec(`
    insert into public.playlists (id, youtube_playlist_id, title) values ('${playlist}', 'PL-${playlist}', 'P');
    insert into public.videos (id, playlist_id, youtube_video_id, title, duration_seconds, position)
      values ('${videos[0]}', '${playlist}', '${ytIds[0]}', 'V1', 60, 1), ('${videos[1]}', '${playlist}', '${ytIds[1]}', 'V2', 60, 2);
    insert into public.plans (id, user_id, playlist_id, subject, level, start_date, duration_days, daily_minutes)
      values ('${plan}', '${student}', '${playlist}', 'S', 'beginner', current_date, 30, 60);
    insert into public.sections (id, plan_id, name, position) values ('${section}', '${plan}', 's', 1);
    insert into public.section_videos (section_id, video_id, position) values ('${section}', '${videos[0]}', 1), ('${section}', '${videos[1]}', 2);
  `);
  return { student, playlist, plan, section, videos, key: sectionKey(ytIds) };
}

const finishSection = (w: World) =>
  db.exec(`insert into public.progress (user_id, plan_id, video_id, completed_at)
           values ('${w.student}', '${w.plan}', '${w.videos[0]}', now()), ('${w.student}', '${w.plan}', '${w.videos[1]}', now())`);

const questionsJson = (n: number, videoId: string) =>
  JSON.stringify(
    Array.from({ length: n }, (_, i) => ({
      question: `Q${i}`,
      options: ["a", "b", "c", "d"],
      correct_index: i % 4,
      explanation: "because",
      source_video_id: videoId,
      timestamp_seconds: 0,
    })),
  );

const saveSql = (w: World, variant: number, questions: string) =>
  `select public.save_quiz('${w.playlist}', '${w.key}', ${variant}, 's', 'm', '${questions}'::jsonb) as id`;

async function saveQuiz(w: World, variant: number) {
  return (await asService(saveSql(w, variant, questionsJson(5, w.videos[0]))))[0].id as string;
}

const unlockSql = (w: World, quiz: string) => `select public.unlock_quiz('${w.plan}', '${w.section}', '${quiz}')`;
const submitSql = (w: World, quiz: string, answers: string) =>
  `select public.submit_quiz_attempt('${w.plan}', '${w.section}', '${quiz}', '${answers}'::jsonb) as id`;

async function answerKey(quiz: string) {
  return (await db.query<{ id: string; c: number }>(`select id, correct_index c from public.questions where quiz_id = '${quiz}' order by position`)).rows;
}
const answers = (rows: { id: string; c: number }[], pick: (c: number, i: number) => unknown) =>
  JSON.stringify(Object.fromEntries(rows.map((r, i) => [r.id, pick(r.c, i)])));

const allowance = async (student: string) => (await asStudent(student, "select * from public.quiz_allowance()"))[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid());
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `);
  for (const file of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(fs.readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
}, 60_000);

describe("saving quizzes (service role only)", () => {
  it("refuses students, refuses anything but 5 questions or a foreign video, and saves once", async () => {
    const w = await world();
    const other = await world();
    expect(await code(asStudent(w.student, saveSql(w, 0, questionsJson(5, w.videos[0]))))).toBe("42501");
    expect(await code(asService(saveSql(w, 0, questionsJson(4, w.videos[0]))))).toBe("QZ007");
    expect(await code(asService(saveSql(w, 0, questionsJson(5, other.videos[0]))))).toBe("QZ004");
    const first = await saveQuiz(w, 0);
    expect(await saveQuiz(w, 0)).toBe(first);
    const counts = (await db.query<Row>(`select count(*)::int n from public.questions where quiz_id = '${first}'`)).rows[0];
    expect(counts.n).toBe(5);
  });

  it("the SQL section key matches sectionKey() in the app", async () => {
    const w = await world();
    const sql = (await db.query<{ k: string }>(`select private.section_key('${w.section}') k`)).rows[0].k;
    expect(sql).toBe(w.key);
  });
});

describe("reading quizzes", () => {
  it("hides answers and explanations, allows the question text, and refuses writes", async () => {
    const w = await world();
    const quiz = await saveQuiz(w, 0);
    expect(await code(asStudent(w.student, "select correct_index from public.questions"))).toBe("42501");
    expect(await code(asStudent(w.student, "select explanation from public.questions"))).toBe("42501");
    const visible = await asStudent(w.student, `select id, question, options from public.questions where quiz_id = '${quiz}'`);
    expect(visible).toHaveLength(5);
    expect(await code(asStudent(w.student, `insert into public.quizzes (playlist_id, section_key, section_name, model) values ('${w.playlist}', 'x', 'x', 'x')`))).toBe("42501");
    expect(await code(asStudent(w.student, `update public.questions set question = 'x'`))).toBe("42501");
    expect(await code(asStudent(w.student, `delete from public.quizzes`))).toBe("42501");
  });

  it("shows quizzes only for playlists in the student's own plans", async () => {
    const w = await world();
    const quiz = await saveQuiz(w, 0);
    const stranger = await world();
    expect(await asStudent(w.student, `select id from public.quizzes where id = '${quiz}'`)).toHaveLength(1);
    expect(await asStudent(stranger.student, `select id from public.quizzes where id = '${quiz}'`)).toHaveLength(0);
    expect(await asStudent(stranger.student, `select id from public.questions where quiz_id = '${quiz}'`)).toHaveLength(0);
  });
});

describe("opening and submitting quizzes", () => {
  let w: World;
  let quiz: string;
  beforeEach(async () => {
    w = await world();
    quiz = await saveQuiz(w, 0);
  });

  it("needs a finished section (QZ001) and an opened quiz (QZ006)", async () => {
    expect(await code(asStudent(w.student, unlockSql(w, quiz)))).toBe("QZ001");
    await finishSection(w);
    expect(await code(asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c))))).toBe("QZ006");
  });

  it("grades on the server and dates the attempt itself", async () => {
    await finishSection(w);
    await asStudent(w.student, unlockSql(w, quiz));
    const key = await answerKey(quiz);
    await asStudent(w.student, submitSql(w, quiz, answers(key, (c) => c)));
    await asStudent(w.student, submitSql(w, quiz, answers(key, (c, i) => (i === 0 ? (c + 1) % 4 : c))));
    const rows = await asStudent(
      w.student,
      `select kind, score, total, taken_at > now() - interval '1 minute' as fresh, taken_on is not null as dated
       from public.quiz_attempts where quiz_id = '${quiz}' order by score desc`,
    );
    expect(rows).toEqual([
      { kind: "section", score: 5, total: 5, fresh: true, dated: true },
      { kind: "section", score: 4, total: 5, fresh: true, dated: true },
    ]);
  });

  it("refuses answers that do not match the quiz (QZ003)", async () => {
    await finishSection(w);
    await asStudent(w.student, unlockSql(w, quiz));
    const key = await answerKey(quiz);
    const missing = JSON.stringify(Object.fromEntries(key.slice(1).map((r) => [r.id, 0])));
    for (const bad of [missing, answers(key, () => 4), answers(key, () => "1"), "[]"]) {
      expect(await code(asStudent(w.student, submitSql(w, quiz, bad)))).toBe("QZ003");
    }
  });

  it("refuses a direct insert, whatever date the student sends", async () => {
    expect(
      await code(
        asStudent(
          w.student,
          `insert into public.quiz_attempts (user_id, quiz_id, plan_id, kind, answers, score, total, taken_at)
           values ('${w.student}', '${quiz}', '${w.plan}', 'section', '{}', 5, 5, '2020-01-01')`,
        ),
      ),
    ).toBe("42501");
  });

  it("refuses a quiz without exactly 5 questions (QZ007), and an empty section (QZ004)", async () => {
    await finishSection(w);
    const broken = uuid("f0000000");
    await db.exec(`insert into public.quizzes (id, playlist_id, section_key, section_name, model, variant) values ('${broken}', '${w.playlist}', '${w.key}', 's', 'm', 5)`);
    await db.exec(`insert into public.questions (quiz_id, source_video_id, question, options, correct_index, explanation, position)
                   select '${broken}', '${w.videos[0]}', 'x', '["a","b","c","d"]', 0, 'e', g from generate_series(0, 2) g`);
    expect(await code(asStudent(w.student, unlockSql(w, broken)))).toBe("QZ007");
    const empty = uuid("dddddddd");
    await db.exec(`insert into public.sections (id, plan_id, name, position) values ('${empty}', '${w.plan}', 'e', 2)`);
    expect(await code(asStudent(w.student, `select public.unlock_quiz('${w.plan}', '${empty}', '${quiz}')`))).toBe("QZ004");
  });

  it("refuses another student's plan, attempts and reviews", async () => {
    await finishSection(w);
    await asStudent(w.student, unlockSql(w, quiz));
    const attempt = (await asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c))))[0].id;
    const stranger = await newStudent();
    expect(await code(asStudent(stranger, unlockSql(w, quiz)))).toBe("42501");
    expect(await code(asStudent(stranger, submitSql(w, quiz, "{}")))).toBe("42501");
    expect(await asStudent(stranger, `select * from public.quiz_attempt_review('${attempt}')`)).toHaveLength(0);
    expect(await asStudent(stranger, "select * from public.quiz_attempts")).toHaveLength(0);
    expect(await asStudent(stranger, "select * from public.quiz_unlocks")).toHaveLength(0);
  });

  it("on a paused plan, refuses opening and submitting (PL005) but shows past results", async () => {
    await finishSection(w);
    await asStudent(w.student, unlockSql(w, quiz));
    const attempt = (await asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c))))[0].id;
    await db.exec(`update public.plans set status = 'paused' where id = '${w.plan}'`);
    expect(await code(asStudent(w.student, unlockSql(w, quiz)))).toBe("PL005");
    expect(await code(asStudent(w.student, submitSql(w, quiz, "{}")))).toBe("PL005");
    const review = await asStudent(w.student, `select correct_index, explanation from public.quiz_attempt_review('${attempt}')`);
    expect(review).toHaveLength(5);
    expect(review[0].explanation).toBe("because");
  });
});

describe("3 quizzes a week", () => {
  it("counts every quiz once, refuses the 4th (QZ002), keeps retakes and resets next week", async () => {
    const w = await world();
    await finishSection(w);
    const quizzes = [await saveQuiz(w, 0), await saveQuiz(w, 1), await saveQuiz(w, 2), await saveQuiz(w, 3)];
    expect(await allowance(w.student)).toMatchObject({ weekly_limit: 3, used: 0, remaining: 3 });
    await asStudent(w.student, unlockSql(w, quizzes[0]));
    await asStudent(w.student, unlockSql(w, quizzes[0]));
    expect(await allowance(w.student)).toMatchObject({ used: 1, remaining: 2 });
    await asStudent(w.student, unlockSql(w, quizzes[1]));
    await asStudent(w.student, unlockSql(w, quizzes[2]));
    expect(await allowance(w.student)).toMatchObject({ used: 3, remaining: 0 });
    expect(await code(asStudent(w.student, unlockSql(w, quizzes[3])))).toBe("QZ002");
    expect(await code(asStudent(w.student, submitSql(w, quizzes[1], answers(await answerKey(quizzes[1]), () => 0))))).toBe("ok");
    await db.exec(`update public.quiz_unlocks set week_start = week_start - 7 where user_id = '${w.student}'`);
    expect(await code(asStudent(w.student, unlockSql(w, quizzes[3])))).toBe("ok");
  });

  it("resets on the Monday after this week", async () => {
    const w = await world();
    const { resets_on } = await allowance(w.student);
    const reset = new Date(resets_on as string);
    expect(reset.getUTCDay()).toBe(1);
  });

  it("deleting attempts does not reset the count, and students cannot delete unlocks", async () => {
    const w = await world();
    await finishSection(w);
    const quiz = await saveQuiz(w, 0);
    await asStudent(w.student, unlockSql(w, quiz));
    await asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c)));
    expect(await code(asStudent(w.student, "delete from public.quiz_attempts"))).toBe("ok");
    expect(await code(asStudent(w.student, "delete from public.quiz_unlocks"))).toBe("42501");
    expect(await allowance(w.student)).toMatchObject({ used: 1 });
  });

  it("a retired quiz raises QZ005 but keeps its results, and its replacement does not count", async () => {
    const w = await world();
    await finishSection(w);
    const quiz = await saveQuiz(w, 0);
    await asStudent(w.student, unlockSql(w, quiz));
    const attempt = (await asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c))))[0].id;
    await asStudent(w.student, unlockSql(w, await saveQuiz(w, 1)));
    await asStudent(w.student, unlockSql(w, await saveQuiz(w, 2)));
    await db.exec(`update public.quizzes set retired_at = now() where id = '${quiz}'`);
    expect(await code(asStudent(w.student, submitSql(w, quiz, "{}")))).toBe("QZ005");
    expect(await asStudent(w.student, `select * from public.quiz_attempt_review('${attempt}')`)).toHaveLength(5);
    const replacement = await saveQuiz(w, 0);
    expect(replacement).not.toBe(quiz);
    expect(await allowance(w.student)).toMatchObject({ used: 3, remaining: 0 });
    expect(await code(asStudent(w.student, unlockSql(w, replacement)))).toBe("ok");
    expect(await allowance(w.student)).toMatchObject({ used: 3 });
  });
});

describe("reports", () => {
  it("one per student per question, only on a quiz they took, at most 500 characters, no edits", async () => {
    const w = await world();
    await finishSection(w);
    const quiz = await saveQuiz(w, 0);
    const untaken = await saveQuiz(w, 1);
    await asStudent(w.student, unlockSql(w, quiz));
    await asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c)));
    const [q0, q1] = await answerKey(quiz);
    const report = (who: string, question: string, reason = "null") =>
      `insert into public.question_reports (user_id, question_id, reason) values ('${who}', '${question}', ${reason})`;
    expect(await code(asStudent(w.student, report(w.student, q0.id, "'wrong'")))).toBe("ok");
    expect(await code(asStudent(w.student, report(w.student, q0.id)))).toBe("23505");
    expect(await code(asStudent(w.student, report(w.student, (await answerKey(untaken))[0].id)))).toBe("42501");
    expect(await code(asStudent(w.student, report(w.student, q1.id, `'${"x".repeat(501)}'`)))).toBe("23514");
    const stranger = await newStudent();
    expect(await code(asStudent(stranger, report(stranger, q1.id)))).toBe("42501");
    expect(await code(asStudent(w.student, report(stranger, q1.id)))).toBe("42501");
    expect(await code(asStudent(w.student, "update public.question_reports set reason = 'y'"))).toBe("42501");
    expect(await code(asStudent(w.student, "delete from public.question_reports"))).toBe("42501");
  });
});

describe("usage caps", () => {
  const consume = (student: string, kind: string) => asStudent(student, `select public.consume_usage('${kind}') as id`);
  const fill = (kind: string, n: number) =>
    db.exec(`insert into private.usage_events (kind, user_id) select '${kind}', null from generate_series(1, ${n})`);
  beforeEach(async () => {
    await db.exec("delete from private.usage_events");
  });

  it("students cannot read the counter table, and anonymous callers cannot count", async () => {
    const student = await newStudent();
    expect(await code(asStudent(student, "select * from private.usage_events"))).toBe("42501");
    expect(await code(as("anon", null, "select public.consume_usage('ai_call')"))).toBe("42501");
    expect(await code(consume(student, "something"))).toBe("22023");
  });

  it("30 AI calls per student a day (AI001)", async () => {
    const student = await newStudent();
    for (let i = 0; i < 30; i++) await consume(student, "ai_call");
    expect(await code(consume(student, "ai_call"))).toBe("AI001");
    expect((await asStudent(student, "select ai_calls_left from public.usage_status()"))[0].ai_calls_left).toBe(0);
  });

  it("250 AI calls a day for everyone (AI002), then a pause until tomorrow", async () => {
    const student = await newStudent();
    await fill("ai_call", 250);
    expect(await code(consume(student, "ai_call"))).toBe("AI002");
    const status = (await asStudent(student, "select ai_paused, ai_resumes_on = (now() at time zone 'UTC')::date + 1 as tomorrow from public.usage_status()"))[0];
    expect(status).toEqual({ ai_paused: "day", tomorrow: true });
  });

  it("6,500 AI calls a month for everyone (AI003), then a pause until the 1st; opened quizzes still work", async () => {
    const w = await world();
    await finishSection(w);
    const quiz = await saveQuiz(w, 0);
    await db.exec(`insert into private.usage_events (kind, user_id, used_at)
                   select 'ai_call', null, date_trunc('month', now() at time zone 'UTC') at time zone 'UTC' from generate_series(1, 6500)`);
    expect(await code(consume(w.student, "ai_call"))).toBe("AI003");
    const status = (await asStudent(w.student, "select ai_paused, extract(day from ai_resumes_on)::int as day from public.usage_status()"))[0];
    expect(status).toEqual({ ai_paused: "month", day: 1 });
    expect(await code(asStudent(w.student, unlockSql(w, quiz)))).toBe("ok");
  });

  it("refunds: students cannot refund; a service-role refund works once and stops the call counting", async () => {
    const student = await newStudent();
    const first = (await consume(student, "ai_call"))[0].id as number;
    for (let i = 0; i < 29; i++) await consume(student, "ai_call");
    expect(await code(asStudent(student, `select public.refund_ai_call(${first})`))).toBe("42501");
    expect((await asService(`select public.refund_ai_call(${first}) as r`))[0].r).toBe(true);
    expect((await asService(`select public.refund_ai_call(${first}) as r`))[0].r).toBe(false);
    const kept = (await db.query<Row>(`select refunded_at is not null as refunded from private.usage_events where id = ${first}`)).rows[0];
    expect(kept.refunded).toBe(true);
    expect(await code(consume(student, "ai_call"))).toBe("ok");
    expect(await code(consume(student, "ai_call"))).toBe("AI001");
  });

  it("10 playlist searches per student a day (YT001), without affecting others", async () => {
    const [a, b] = [await newStudent(), await newStudent()];
    for (let i = 0; i < 10; i++) await consume(a, "plan_search");
    expect(await code(consume(a, "plan_search"))).toBe("YT001");
    expect(await code(consume(b, "plan_search"))).toBe("ok");
  });

  it("one student cannot use up the 80 YouTube searches: 10 each (YT001), then 80 for everyone (YT002)", async () => {
    const [a, b] = [await newStudent(), await newStudent()];
    for (let i = 0; i < 10; i++) await consume(a, "youtube_search");
    expect(await code(consume(a, "youtube_search"))).toBe("YT001");
    expect(await code(consume(b, "youtube_search"))).toBe("ok");
    expect((await asStudent(b, "select youtube_search_paused from public.usage_status()"))[0].youtube_search_paused).toBe(false);
    await fill("youtube_search", 69);
    expect(await code(consume(b, "youtube_search"))).toBe("YT002");
    expect((await asStudent(b, "select youtube_search_paused from public.usage_status()"))[0].youtube_search_paused).toBe(true);
  });

  it("deletes rows older than 40 days", async () => {
    const student = await newStudent();
    await db.exec("insert into private.usage_events (kind, used_at) values ('ai_call', now() - interval '41 days')");
    await consume(student, "plan_search");
    expect((await db.query<Row>("select count(*)::int n from private.usage_events where kind = 'ai_call'")).rows[0].n).toBe(0);
  });
});

describe("YouTube search cache", () => {
  it("is closed to students and anonymous users, with row-level security and no policies", async () => {
    const student = await newStudent();
    for (const sql of [
      "select * from public.youtube_searches",
      "insert into public.youtube_searches (query_key, results) values ('k', '[]')",
      "update public.youtube_searches set results = '[]'",
      "delete from public.youtube_searches",
    ]) {
      expect(await code(asStudent(student, sql))).toBe("42501");
    }
    expect(await code(as("anon", null, "select * from public.youtube_searches"))).toBe("42501");
    const rls = (await db.query<Row>(
      "select relrowsecurity as on, (select count(*)::int from pg_policies where tablename = 'youtube_searches') as policies from pg_class where relname = 'youtube_searches'",
    )).rows[0];
    expect(rls).toEqual({ on: true, policies: 0 });
  });

  it("the service role writes lists only, and each save deletes entries older than 7 days", async () => {
    expect(await code(asService("insert into public.youtube_searches (query_key, results) values ('x', '{}')"))).toBe("23514");
    await db.exec(`alter table public.youtube_searches disable trigger youtube_searches_prune;
      insert into public.youtube_searches (query_key, results, fetched_at)
        values ('old subject', '[]', now() - interval '8 days'), ('six days', '[]', now() - interval '6 days');
      alter table public.youtube_searches enable trigger youtube_searches_prune;`);
    await asService(`insert into public.youtube_searches (query_key, results) values ('new subject', '[{"id":"PL1"}]')
                     on conflict (query_key) do update set results = excluded.results, fetched_at = now()`);
    const keys = (await asService("select query_key from public.youtube_searches order by query_key")).map((r) => r.query_key);
    expect(keys).toEqual(["new subject", "six days"]);
  });
});

describe("deleting an account", () => {
  it("removes attempts, unlocks and reports, and unlinks usage rows without removing them", async () => {
    const w = await world();
    await finishSection(w);
    const quiz = await saveQuiz(w, 0);
    await asStudent(w.student, unlockSql(w, quiz));
    await asStudent(w.student, submitSql(w, quiz, answers(await answerKey(quiz), (c) => c)));
    const [q0] = await answerKey(quiz);
    await asStudent(w.student, `insert into public.question_reports (user_id, question_id) values ('${w.student}', '${q0.id}')`);
    const event = (await asStudent(w.student, "select public.consume_usage('ai_call') as id"))[0].id;
    await db.exec(`delete from auth.users where id = '${w.student}'`);
    const left = (await db.query<Row>(`select
      (select count(*)::int from public.quiz_attempts where user_id = '${w.student}') as attempts,
      (select count(*)::int from public.quiz_unlocks where user_id = '${w.student}') as unlocks,
      (select count(*)::int from public.question_reports where user_id = '${w.student}') as reports,
      (select user_id from private.usage_events where id = ${event}) as usage_user,
      (select count(*)::int from private.usage_events where id = ${event}) as usage_rows`)).rows[0];
    expect(left).toEqual({ attempts: 0, unlocks: 0, reports: 0, usage_user: null, usage_rows: 1 });
  });
});

// Keep the sha256 helper honest against Node's own implementation.
it("sectionKey is sha256 of 'v1:' and the ordered video ids", () => {
  expect(sectionKey(["a", "b"])).toBe(crypto.createHash("sha256").update("v1:a,b").digest("hex"));
});

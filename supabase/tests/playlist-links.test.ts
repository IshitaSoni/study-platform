import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * Plans from a pasted link (20261226090000_playlist_links.sql): the playlist_link caps, the
 * plan's source, and the anonymous daily counts. Real migrations in PGlite, with Supabase's
 * auth schema and roles stubbed.
 */

const MIGRATIONS = path.resolve(__dirname, "../migrations");

let db: PGlite;
let counter = 0;
const uuid = (prefix: string) => `${prefix}-0000-0000-0000-${String(++counter).padStart(12, "0")}`;
type Row = Record<string, unknown>;

async function asStudent(userId: string, sql: string) {
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userId}'`);
  try {
    return (await db.query<Row>(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}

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

async function newPlaylist() {
  const id = uuid("aaaaaaaa");
  await db.exec(`insert into public.playlists (id, youtube_playlist_id, title) values ('${id}', 'PL${id.replace(/-/g, "")}', 'P')`);
  return id;
}

const insertPlan = (student: string, playlist: string, source?: string) =>
  `insert into public.plans (id, user_id, playlist_id, subject, level, start_date, duration_days, daily_minutes${source ? ", source" : ""})
   values ('${uuid("cccccccc")}', '${student}', '${playlist}', 'S', 'beginner', current_date, 30, 60${source ? `, '${source}'` : ""})
   returning id, source`;

const consume = (student: string, kind: string) => asStudent(student, `select public.consume_usage('${kind}')`);
const fill = (kind: string, n: number) =>
  db.exec(`insert into private.usage_events (kind, user_id) select '${kind}', null from generate_series(1, ${n})`);
const stats = async () =>
  (await db.query<Row>("select searches, link_checks, plans_from_search, plans_from_link from private.daily_plan_stats where day = (now() at time zone 'UTC')::date")).rows[0] ?? {
    searches: 0,
    link_checks: 0,
    plans_from_search: 0,
    plans_from_link: 0,
  };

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

beforeEach(async () => {
  await db.exec("delete from private.usage_events; delete from private.daily_plan_stats");
});

describe("playlist link caps", () => {
  it("allows 10 checks per student a day, then YT003", async () => {
    const student = await newStudent();
    for (let i = 0; i < 10; i++) expect(await code(consume(student, "playlist_link"))).toBe("ok");
    expect(await code(consume(student, "playlist_link"))).toBe("YT003");
    expect((await asStudent(student, "select playlist_links_left from public.usage_status()"))[0].playlist_links_left).toBe(0);
  });

  it("stops one student at 10, so they cannot use up the 50 for everyone", async () => {
    const greedy = await newStudent();
    for (let i = 0; i < 25; i++) await code(consume(greedy, "playlist_link"));
    const total = (await db.query<Row>("select count(*)::int n from private.usage_events where kind = 'playlist_link'")).rows[0].n;
    expect(total).toBe(10);
    const other = await newStudent();
    expect(await code(consume(other, "playlist_link"))).toBe("ok");
    expect((await asStudent(other, "select playlist_links_left from public.usage_status()"))[0].playlist_links_left).toBe(9);
  });

  it("pauses link checks for everyone at 50 a day (YT004)", async () => {
    await fill("playlist_link", 50);
    const student = await newStudent();
    expect(await code(consume(student, "playlist_link"))).toBe("YT004");
    expect((await asStudent(student, "select playlist_links_left from public.usage_status()"))[0].playlist_links_left).toBe(0);
  });

  it("counts link checks apart from searches", async () => {
    const student = await newStudent();
    for (let i = 0; i < 10; i++) await consume(student, "plan_search");
    expect(await code(consume(student, "plan_search"))).toBe("YT001");
    expect(await code(consume(student, "playlist_link"))).toBe("ok");
  });

  it("still refuses unknown kinds", async () => {
    const student = await newStudent();
    expect(await code(consume(student, "something_else"))).toBe("22023");
  });
});

describe("where a plan came from", () => {
  it("defaults to search, accepts link, refuses anything else", async () => {
    const playlist = await newPlaylist();
    const a = await newStudent();
    expect((await asStudent(a, insertPlan(a, playlist)))[0].source).toBe("search");
    const b = await newStudent();
    expect((await asStudent(b, insertPlan(b, playlist, "link")))[0].source).toBe("link");
    const c = await newStudent();
    expect(await code(asStudent(c, insertPlan(c, playlist, "upload")))).toBe("23514");
  });

  it("cannot be changed by the student afterwards", async () => {
    const playlist = await newPlaylist();
    const student = await newStudent();
    const plan = (await asStudent(student, insertPlan(student, playlist, "link")))[0].id;
    expect(await code(asStudent(student, `update public.plans set source = 'search' where id = '${plan}'`))).toBe("PL003");
  });

  it("keeps the existing plan rules for link plans (one active plan)", async () => {
    const playlist = await newPlaylist();
    const student = await newStudent();
    expect(await code(asStudent(student, insertPlan(student, playlist, "link")))).toBe("ok");
    expect(await code(asStudent(student, insertPlan(student, playlist, "link")))).not.toBe("ok");
  });

  it("lets two students use the same catalogue playlist", async () => {
    const playlist = await newPlaylist();
    const a = await newStudent();
    const b = await newStudent();
    expect(await code(asStudent(a, insertPlan(a, playlist, "link")))).toBe("ok");
    expect(await code(asStudent(b, insertPlan(b, playlist, "link")))).toBe("ok");
    const rows = (await db.query<Row>(`select count(*)::int n from public.playlists where id = '${playlist}'`)).rows[0];
    expect(rows.n).toBe(1);
  });
});

describe("level (20261227090000_link_plans_without_level.sql)", () => {
  const planWithLevel = (student: string, playlist: string, source: string, level: string) =>
    `insert into public.plans (id, user_id, playlist_id, subject, level, start_date, duration_days, daily_minutes, source)
     values ('${uuid("cccccccc")}', '${student}', '${playlist}', 'S', ${level}, current_date, 30, 60, '${source}') returning id, level`;

  it("lets a link plan have no level", async () => {
    const playlist = await newPlaylist();
    const student = await newStudent();
    const rows = await asStudent(student, planWithLevel(student, playlist, "link", "null"));
    expect(rows[0].level).toBeNull();
  });

  it("still needs a level on a search plan", async () => {
    const playlist = await newPlaylist();
    const student = await newStudent();
    expect(await code(asStudent(student, planWithLevel(student, playlist, "search", "null")))).toBe("23514");
    expect(await code(asStudent(student, planWithLevel(student, playlist, "search", "'beginner'")))).toBe("ok");
  });

  it("cannot remove the level from a search plan afterwards", async () => {
    const playlist = await newPlaylist();
    const student = await newStudent();
    const plan = (await asStudent(student, planWithLevel(student, playlist, "search", "'advanced'")))[0].id;
    expect(await code(asStudent(student, `update public.plans set level = null where id = '${plan}'`))).toBe("23514");
  });
});

describe("the catalogue keeps one row per YouTube playlist", () => {
  it("an upsert of the same playlist reuses the row and its videos", async () => {
    const upsert = `insert into public.playlists (youtube_playlist_id, title) values ('PLsameplaylist0000000001', 'T')
      on conflict (youtube_playlist_id) do update set title = excluded.title returning id`;
    const first = (await db.query<Row>(upsert)).rows[0].id;
    const second = (await db.query<Row>(upsert)).rows[0].id;
    expect(second).toBe(first);
    const video = `insert into public.videos (playlist_id, youtube_video_id, title, duration_seconds, position)
      values ('${first}', 'vid00000001', 'V', 60, 0) on conflict (playlist_id, youtube_video_id) do nothing`;
    await db.exec(video);
    await db.exec(video);
    const n = (await db.query<Row>(`select count(*)::int n from public.videos where playlist_id = '${first}'`)).rows[0].n;
    expect(n).toBe(1);
  });
});

describe("anonymous daily counts", () => {
  it("counts searches, link checks and new plans by source, with no student in the row", async () => {
    const student = await newStudent();
    await consume(student, "plan_search");
    await consume(student, "plan_search");
    await consume(student, "playlist_link");
    await consume(student, "youtube_search"); // not a statistic
    await asStudent(student, insertPlan(student, await newPlaylist(), "link"));
    expect(await stats()).toEqual({ searches: 2, link_checks: 1, plans_from_search: 0, plans_from_link: 1 });
    const columns = (await db.query<Row>(
      "select column_name from information_schema.columns where table_schema = 'private' and table_name = 'daily_plan_stats' order by ordinal_position",
    )).rows.map((r) => r.column_name);
    expect(columns).toEqual(["day", "searches", "link_checks", "plans_from_search", "plans_from_link"]);
  });

  it("does not count a refused search, link check or plan", async () => {
    const student = await newStudent();
    for (let i = 0; i < 10; i++) await consume(student, "plan_search");
    await code(consume(student, "plan_search")); // YT001
    const playlist = await newPlaylist();
    await asStudent(student, insertPlan(student, playlist));
    await code(asStudent(student, insertPlan(student, playlist))); // second active plan refused
    expect(await stats()).toEqual({ searches: 10, link_checks: 0, plans_from_search: 1, plans_from_link: 0 });
  });

  it("is closed to students", async () => {
    const student = await newStudent();
    expect(await code(asStudent(student, "select * from private.daily_plan_stats"))).toBe("42501");
    expect(await code(asStudent(student, "insert into private.daily_plan_stats (day) values (current_date)"))).toBe("42501");
    expect(await code(asStudent(student, "select private.bump_daily_plan_stat('searches')"))).toBe("42501");
    const rls = (await db.query<Row>("select relrowsecurity from pg_class where oid = 'private.daily_plan_stats'::regclass")).rows[0];
    expect(rls.relrowsecurity).toBe(true);
  });

  it("reads with the query in docs/decisions.md", async () => {
    const student = await newStudent();
    for (let i = 0; i < 3; i++) await consume(student, "plan_search");
    await asStudent(student, insertPlan(student, await newPlaylist()));
    const row = (await db.query<Row>(`
      select day, searches, plans_from_search,
             greatest(searches - plans_from_search, 0) as searches_without_plan,
             link_checks, plans_from_link
      from private.daily_plan_stats order by day desc limit 30`)).rows[0];
    expect(row.searches_without_plan).toBe(2);
  });
});

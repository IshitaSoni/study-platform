-- Core schema for Study Platform (PRD section 8).
-- Per-user tables reference auth.users with ON DELETE CASCADE, so deleting an
-- account removes all of that user's data. RLS is in the next migration.

-- Enums ---------------------------------------------------------------------

create type public.level as enum ('beginner', 'intermediate', 'advanced');
create type public.plan_status as enum ('active', 'paused', 'completed', 'abandoned');
create type public.activity_type as enum ('video', 'quiz', 'rest', 'freeze');
create type public.quiz_kind as enum ('section', 'on_demand');

-- Shared helpers ------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Profiles (one per auth user; no email stored here) ------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  timezone text not null default 'UTC',
  daily_study_minutes integer not null default 60
    check (daily_study_minutes between 10 and 1440),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- YouTube catalogue (shared, written only by the server with the service role)

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  youtube_playlist_id text not null unique,
  title text not null,
  channel_title text,
  video_count integer not null default 0,
  total_duration_seconds integer not null default 0,
  fetched_at timestamptz not null default now()
);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  youtube_video_id text not null,
  title text not null,
  duration_seconds integer not null check (duration_seconds >= 0),
  position integer not null check (position >= 0),
  fetched_at timestamptz not null default now(),
  unique (playlist_id, position),
  unique (playlist_id, youtube_video_id)
);

-- Plans ---------------------------------------------------------------------

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  playlist_id uuid not null references public.playlists (id),
  subject text not null,
  level public.level not null,
  start_date date not null,
  duration_days integer not null check (duration_days between 1 and 365),
  daily_minutes integer not null check (daily_minutes between 10 and 1440),
  status public.plan_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index plans_user_id_idx on public.plans (user_id, status);

create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  name text not null,
  position integer not null check (position >= 0),
  unique (plan_id, position)
);

-- Which videos belong to which section, in order.
create table public.section_videos (
  section_id uuid not null references public.sections (id) on delete cascade,
  video_id uuid not null references public.videos (id),
  position integer not null check (position >= 0),
  primary key (section_id, video_id),
  unique (section_id, position)
);

create table public.day_goals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  section_id uuid references public.sections (id) on delete set null,
  goal_date date not null,
  is_buffer_day boolean not null default false,
  -- When set, a quiz for this section is scheduled on this day.
  quiz_section_id uuid references public.sections (id) on delete set null,
  unique (plan_id, goal_date)
);

-- A video longer than one day's capacity may appear on several days, each with a segment.
create table public.day_goal_videos (
  id uuid primary key default gen_random_uuid(),
  day_goal_id uuid not null references public.day_goals (id) on delete cascade,
  video_id uuid not null references public.videos (id),
  position integer not null check (position >= 0),
  start_seconds integer check (start_seconds >= 0),
  end_seconds integer check (end_seconds > start_seconds),
  unique (day_goal_id, position)
);

-- Progress and notes --------------------------------------------------------

create table public.progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id uuid not null references public.videos (id),
  plan_id uuid not null references public.plans (id) on delete cascade,
  watched_seconds integer not null default 0 check (watched_seconds >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, video_id, plan_id)
);

create trigger progress_updated_at before update on public.progress
  for each row execute function public.set_updated_at();

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id uuid not null references public.videos (id),
  plan_id uuid not null references public.plans (id) on delete cascade,
  content jsonb not null default '{}'::jsonb,       -- Tiptap document
  referenced_timestamps integer[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, video_id, plan_id)
);

create trigger notes_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

-- Quizzes (shared per playlist section, written only by the server) ---------

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  -- Hash of the ordered video ids in the section, so identical sections share one quiz.
  section_key text not null,
  section_name text not null,
  model text not null,
  created_at timestamptz not null default now(),
  unique (playlist_id, section_key)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  source_video_id uuid not null references public.videos (id),
  timestamp_seconds integer not null default 0 check (timestamp_seconds >= 0),
  question text not null,
  options jsonb not null,                            -- array of answer strings
  correct_index integer not null check (correct_index >= 0),
  explanation text not null,
  position integer not null check (position >= 0),
  unique (quiz_id, position)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_id uuid not null references public.quizzes (id),
  plan_id uuid not null references public.plans (id) on delete cascade,
  kind public.quiz_kind not null,                    -- on_demand counts toward the weekly free limit
  answers jsonb not null,                            -- { question_id: chosen_index }
  score integer not null check (score >= 0),
  total integer not null check (total > 0),
  taken_at timestamptz not null default now()
);

create index quiz_attempts_user_idx on public.quiz_attempts (user_id, taken_at desc);

-- "Report this question" button (required for AI-generated content).
create table public.question_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);

-- Streaks -------------------------------------------------------------------

create table public.streak_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Calendar date in the user's own timezone.
  day date not null,
  activity public.activity_type not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day, activity)
);

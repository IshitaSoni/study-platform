-- Harden SECURITY DEFINER functions flagged by the Supabase Security Advisor.
--
-- 1. handle_new_user() is a trigger function. It must never be callable through
--    the API (/rest/v1/rpc), so nobody gets EXECUTE on it. Triggers do not check
--    EXECUTE at fire time, so the on_auth_user_created trigger keeps working.
-- 2. The ownership helpers move out of the API-exposed "public" schema into a
--    "private" schema that PostgREST does not expose. ALTER FUNCTION ... SET SCHEMA
--    keeps the function bodies and every policy that uses them intact: policies
--    store a reference to the function, so they now resolve to private.owns_*.
--
-- rls_auto_enable() is not touched: it comes from Supabase's automatic-RLS
-- setting, not from our migrations.

-- 1. Trigger function: no one can call it directly ---------------------------
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 2. Ownership helpers -> private schema ------------------------------------
create schema if not exists private;

-- The schema is invisible to the API; signed-in users only need USAGE so that
-- RLS policies they trigger can call the helpers.
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.owns_plan(uuid) set schema private;
alter function public.owns_section(uuid) set schema private;
alter function public.owns_day_goal(uuid) set schema private;

-- Grants: only the signed-in role evaluates policies that call these.
revoke execute on function private.owns_plan(uuid) from public, anon;
revoke execute on function private.owns_section(uuid) from public, anon;
revoke execute on function private.owns_day_goal(uuid) from public, anon;
grant execute on function private.owns_plan(uuid) to authenticated;
grant execute on function private.owns_section(uuid) to authenticated;
grant execute on function private.owns_day_goal(uuid) to authenticated;

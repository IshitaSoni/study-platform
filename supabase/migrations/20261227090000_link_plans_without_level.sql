-- Plans from a pasted playlist link have no level: the student is not asked for one, and
-- nothing invents it. Search plans still need one, because level is used to rank search
-- results. Existing rows are all search plans with a level, so nothing changes for them.
alter table public.plans alter column level drop not null;
alter table public.plans add constraint plans_level_needed_for_search
  check (level is not null or source = 'link');

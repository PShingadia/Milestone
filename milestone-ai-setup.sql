-- Milestone AI route assistant: allow a separate daily count for route requests ("plan").
-- Run once in Supabase (project Momentum Coach): SQL Editor > New query > paste > Run.
-- Safe to run more than once. Needs coach-setup.sql to have been run first.

alter table public.coach_usage drop constraint if exists coach_usage_kind_check;
alter table public.coach_usage add constraint coach_usage_kind_check check (kind in ('checkin', 'message', 'plan'));

create or replace function public.coach_take(p_kind text, p_limit int)
returns int language plpgsql security definer set search_path = public as $$
declare v int; d date := (now() at time zone 'Europe/London')::date;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_kind not in ('checkin', 'message', 'plan') then raise exception 'bad kind'; end if;
  insert into coach_usage (user_id, day, kind, n) values (auth.uid(), d, p_kind, 1)
  on conflict (user_id, day, kind) do update set n = coach_usage.n + 1 where coach_usage.n < greatest(p_limit, 0)
  returning n into v;
  return coalesce(v, -1);
end $$;

revoke all on function public.coach_take(text, int) from public, anon;
grant execute on function public.coach_take(text, int) to authenticated;

-- Seed a small, clearly marked practice roster that coaches can use to learn
-- the evaluation flow. Practice data is excluded from admin review/reporting.
alter table public.athletes add column if not exists is_demo boolean not null default false;
alter table public.evaluations add column if not exists is_demo boolean not null default false;
alter table public.report_cards add column if not exists is_demo boolean not null default false;

create unique index if not exists athletes_demo_name_key
  on public.athletes (full_name) where is_demo;

insert into public.athletes (full_name, group_name, is_demo)
values
  ('Practice Athlete 1', 'Practice', true),
  ('Practice Athlete 2', 'Practice', true),
  ('Practice Athlete 3', 'Practice', true),
  ('Practice Athlete 4', 'Practice', true),
  ('Practice Athlete 5', 'Practice', true)
on conflict (full_name) where is_demo do nothing;

create or replace function public.set_evaluation_demo_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_demo := coalesce((select a.is_demo from public.athletes a where a.id = new.athlete_id), false);
  return new;
end;
$$;
drop trigger if exists set_evaluation_demo_flag on public.evaluations;
create trigger set_evaluation_demo_flag before insert or update of athlete_id on public.evaluations
for each row execute function public.set_evaluation_demo_flag();

update public.evaluations e set is_demo = a.is_demo
from public.athletes a where e.athlete_id = a.id and e.is_demo is distinct from a.is_demo;

create or replace function public.set_report_card_demo_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_demo := coalesce((select e.is_demo from public.evaluations e where e.id = new.evaluation_id), false);
  return new;
end;
$$;
drop trigger if exists set_report_card_demo_flag on public.report_cards;
create trigger set_report_card_demo_flag before insert or update of evaluation_id on public.report_cards
for each row execute function public.set_report_card_demo_flag();

update public.report_cards rc set is_demo = e.is_demo
from public.evaluations e where rc.evaluation_id = e.id and rc.is_demo is distinct from e.is_demo;

create or replace function public.ensure_current_coach_practice_roster()
returns void language plpgsql security definer set search_path = public as $$
declare active_season_id uuid;
begin
  if auth.uid() is null or not public.is_active_coach() then
    raise exception 'Sign in with an active coach account to load the practice roster';
  end if;

  select s.id into active_season_id
  from public.seasons s where s.is_active and not s.is_archived limit 1;
  if active_season_id is null then return; end if;

  insert into public.season_athletes (season_id, athlete_id, full_name, group_name, day, mountain, coach_name)
  select active_season_id, a.id, a.full_name, a.group_name, a.day, a.mountain, a.coach_name
  from public.athletes a where a.is_demo
  on conflict (season_id, athlete_id) do nothing;

  insert into public.coach_roster (coach_id, athlete_id, season_id)
  select auth.uid(), a.id, active_season_id
  from public.athletes a where a.is_demo
  on conflict (coach_id, athlete_id, season_id) do nothing;
end;
$$;
revoke all on function public.ensure_current_coach_practice_roster() from public;
grant execute on function public.ensure_current_coach_practice_roster() to authenticated;

-- Practice profiles remain available when seasons roll over.
create or replace function public.set_coaching_season_status(p_season_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare target public.seasons%rowtype;
begin
  if not public.is_current_user_admin() then raise exception 'Administrator access required'; end if;
  select * into target from public.seasons where id = p_season_id for update;
  if not found then raise exception 'Season not found'; end if;
  if p_action = 'archive' then
    update public.seasons set is_active = false, is_archived = true where id = p_season_id;
    update public.athletes set is_archived = true, archived_at = now() where not is_demo;
  elsif p_action = 'activate' then
    if target.is_archived then raise exception 'Restore the season before activating it'; end if;
    update public.seasons set is_active = false where is_active;
    update public.seasons set is_active = true where id = p_season_id;
    update public.athletes a set is_archived = not exists (
      select 1 from public.season_athletes sa where sa.athlete_id = a.id and sa.season_id = p_season_id
    ), archived_at = case when exists (select 1 from public.season_athletes sa where sa.athlete_id = a.id and sa.season_id = p_season_id) then null else now() end
    where not a.is_demo;
  elsif p_action = 'restore' then
    update public.seasons set is_archived = false where id = p_season_id;
  else raise exception 'Unsupported season action';
  end if;
end;
$$;
revoke all on function public.set_coaching_season_status(uuid, text) from public;
grant execute on function public.set_coaching_season_status(uuid, text) to authenticated;

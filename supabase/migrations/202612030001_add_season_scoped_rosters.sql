-- Give athletes, rosters and evaluations explicit season ownership. Historical
-- records stay readable, while writes are limited to the active season.
alter table public.seasons add column if not exists is_active boolean not null default false;
alter table public.athletes add column if not exists is_archived boolean not null default false;
alter table public.athletes add column if not exists archived_at timestamptz;
alter table public.coaches add column if not exists is_archived boolean not null default false;
alter table public.coaches add column if not exists archived_at timestamptz;
alter table public.coach_roster add column if not exists season_id uuid references public.seasons(id) on delete restrict;
alter table public.evaluations add column if not exists season_id uuid references public.seasons(id) on delete restrict;

-- Preserve already-created seasons and pick the newest unarchived one as current.
update public.seasons set is_active = false;
update public.seasons set is_active = true
where id = (select id from public.seasons where not is_archived order by created_at desc limit 1);

insert into public.seasons (name, is_archived, is_active)
select 'Legacy Records', true, false
where exists (select 1 from public.evaluations where season_id is null)
   or exists (select 1 from public.coach_roster where season_id is null)
on conflict (name) do nothing;

update public.evaluations e set season_id = sl.season_id
from public.season_lessons sl where e.season_lesson_id = sl.id and e.season_id is null;
update public.evaluations e set season_id = s.id
from public.seasons s
where e.season_id is null and s.name = 'Legacy Records';
update public.coach_roster cr set season_id = s.id
from public.seasons s
where cr.season_id is null and s.is_active;
update public.coach_roster cr set season_id = s.id
from public.seasons s
where cr.season_id is null and s.name = 'Legacy Records';

create table if not exists public.season_athletes (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete restrict,
  athlete_id uuid not null references public.athletes(id) on delete restrict,
  full_name text not null,
  group_name text,
  day text,
  mountain text,
  coach_name text,
  created_at timestamptz not null default now(),
  unique (season_id, athlete_id)
);

insert into public.season_athletes (season_id, athlete_id, full_name, group_name, day, mountain, coach_name)
select s.id, a.id, a.full_name, a.group_name, a.day, a.mountain, a.coach_name
from public.athletes a
cross join lateral (select id from public.seasons where is_active limit 1) s
on conflict (season_id, athlete_id) do nothing;

alter table public.coach_roster alter column season_id set not null;
alter table public.evaluations alter column season_id set not null;
alter table public.coach_roster drop constraint if exists coach_roster_coach_id_athlete_id_key;
create unique index if not exists coach_roster_coach_athlete_season_key on public.coach_roster(coach_id, athlete_id, season_id);
create index if not exists evaluations_season_created_idx on public.evaluations(season_id, created_at desc);
create index if not exists season_athletes_season_idx on public.season_athletes(season_id, athlete_id);
create unique index if not exists seasons_one_active_idx on public.seasons(is_active) where is_active;

alter table public.season_athletes enable row level security;
drop policy if exists "Coaches can read season athletes" on public.season_athletes;
create policy "Coaches can read season athletes" on public.season_athletes for select to authenticated using (true);
drop policy if exists "Admins can manage season athletes" on public.season_athletes;
create policy "Admins can manage season athletes" on public.season_athletes for all to authenticated
  using (public.is_current_user_admin()) with check (public.is_current_user_admin());

drop policy if exists "Admins can delete athletes" on public.athletes;
create or replace function public.prevent_athlete_history_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.evaluations e where e.athlete_id = old.id)
     or exists (select 1 from public.season_athletes sa where sa.athlete_id = old.id) then
    raise exception 'This athlete has season or evaluation history. Archive the athlete instead of deleting the profile.';
  end if;
  return old;
end;
$$;
drop trigger if exists prevent_athlete_history_delete on public.athletes;
create trigger prevent_athlete_history_delete before delete on public.athletes
for each row execute function public.prevent_athlete_history_delete();

create or replace function public.is_active_coach()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coaches c where c.id = auth.uid() and not c.is_archived)
$$;
revoke all on function public.is_active_coach() from public;
grant execute on function public.is_active_coach() to authenticated;

drop policy if exists "Coaches can manage their evaluations" on public.evaluations;
drop policy if exists "Coaches can read own evaluations" on public.evaluations;
create policy "Coaches can read own evaluations" on public.evaluations for select to authenticated
  using (auth.uid() = coach_id and public.is_active_coach());
drop policy if exists "Coaches can create active season evaluations" on public.evaluations;
create policy "Coaches can create active season evaluations" on public.evaluations for insert to authenticated
  with check (auth.uid() = coach_id and public.is_active_coach()
    and exists (select 1 from public.seasons s where s.id = season_id and s.is_active and not s.is_archived)
    and exists (select 1 from public.coach_roster cr where cr.coach_id = auth.uid() and cr.athlete_id = evaluations.athlete_id and cr.season_id = evaluations.season_id));
drop policy if exists "Coaches can update active season evaluations" on public.evaluations;
create policy "Coaches can update active season evaluations" on public.evaluations for update to authenticated
  using (auth.uid() = coach_id and public.is_active_coach() and exists (select 1 from public.seasons s where s.id = season_id and s.is_active))
  with check (auth.uid() = coach_id and exists (select 1 from public.seasons s where s.id = season_id and s.is_active)
    and exists (select 1 from public.coach_roster cr where cr.coach_id = auth.uid() and cr.athlete_id = evaluations.athlete_id and cr.season_id = evaluations.season_id));
drop policy if exists "Coaches can delete active season evaluations" on public.evaluations;
create policy "Coaches can delete active season evaluations" on public.evaluations for delete to authenticated
  using (auth.uid() = coach_id and exists (select 1 from public.seasons s where s.id = season_id and s.is_active));

drop policy if exists "Coaches can add to roster" on public.coach_roster;
create policy "Coaches can add to roster" on public.coach_roster for insert to authenticated
  with check (auth.uid() = coach_id and public.is_active_coach()
    and exists (select 1 from public.seasons s where s.id = season_id and s.is_active and not s.is_archived)
    and exists (select 1 from public.season_athletes sa where sa.season_id = coach_roster.season_id and sa.athlete_id = coach_roster.athlete_id));
drop policy if exists "Coaches can remove from roster" on public.coach_roster;
create policy "Coaches can remove from roster" on public.coach_roster for delete to authenticated
  using (auth.uid() = coach_id and exists (select 1 from public.seasons s where s.id = season_id and s.is_active));

create or replace function public.set_coaching_season_status(p_season_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare target public.seasons%rowtype;
begin
  if not public.is_current_user_admin() then raise exception 'Administrator access required'; end if;
  select * into target from public.seasons where id = p_season_id for update;
  if not found then raise exception 'Season not found'; end if;
  if p_action = 'archive' then
    update public.seasons set is_active = false, is_archived = true where id = p_season_id;
    update public.athletes set is_archived = true, archived_at = now();
  elsif p_action = 'activate' then
    if target.is_archived then raise exception 'Restore the season before activating it'; end if;
    update public.seasons set is_active = false where is_active;
    update public.seasons set is_active = true where id = p_season_id;
    update public.athletes a set is_archived = not exists (
      select 1 from public.season_athletes sa where sa.athlete_id = a.id and sa.season_id = p_season_id
    ), archived_at = case when exists (select 1 from public.season_athletes sa where sa.athlete_id = a.id and sa.season_id = p_season_id) then null else now() end;
  elsif p_action = 'restore' then
    update public.seasons set is_archived = false where id = p_season_id;
  else raise exception 'Unsupported season action';
  end if;
end;
$$;
revoke all on function public.set_coaching_season_status(uuid, text) from public;
grant execute on function public.set_coaching_season_status(uuid, text) to authenticated;

create or replace function public.prevent_coach_history_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.evaluations e where e.coach_id = old.id) then
    raise exception 'This coach has evaluation history. Archive the coach instead of deleting the account.';
  end if;
  return old;
end;
$$;
drop trigger if exists prevent_coach_history_delete on public.coaches;
create trigger prevent_coach_history_delete before delete on public.coaches
for each row execute function public.prevent_coach_history_delete();

create or replace function public.protect_coach_archive_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.is_archived is distinct from old.is_archived or new.archived_at is distinct from old.archived_at)
     and auth.role() is distinct from 'service_role' and not public.is_current_user_admin() then
    raise exception 'Only an administrator can archive or restore a coach';
  end if;
  if new.is_archived and new.archived_at is null then new.archived_at := now(); end if;
  if not new.is_archived then new.archived_at := null; end if;
  return new;
end;
$$;
drop trigger if exists protect_coach_archive_status on public.coaches;
create trigger protect_coach_archive_status before update of is_archived, archived_at on public.coaches
for each row execute function public.protect_coach_archive_status();

create or replace function public.protect_athlete_archive_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.is_archived is distinct from old.is_archived or new.archived_at is distinct from old.archived_at)
     and auth.role() is distinct from 'service_role' and not public.is_current_user_admin() then
    raise exception 'Only an administrator can archive or restore an athlete';
  end if;
  if new.is_archived and new.archived_at is null then new.archived_at := now(); end if;
  if not new.is_archived then new.archived_at := null; end if;
  return new;
end;
$$;
drop trigger if exists protect_athlete_archive_status on public.athletes;
create trigger protect_athlete_archive_status before update of is_archived, archived_at on public.athletes
for each row execute function public.protect_athlete_archive_status();
